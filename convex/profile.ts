import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { achievements, achievementNotifications } from "../shared/achievements";
import { spectatorAchievementId, type Milestone } from "../shared/achievement-milestones";
import { qualifiesForTenMillion } from "../shared/achievement-strategies";
import { legacyTechRounds } from "../shared/packs";
import { displayGameStocks } from "../../stockmarket-shared/src/engine/packRules";
import { mutation, query, type MutationCtx as MutationContext, type QueryCtx as QueryContext } from "./_generated/server";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import { currentUser, fail } from "./library";
import { readEngine } from "./engine";
import { marketMilestones } from "./game/achievementHistory";
import { gamePerformance, loadGameHistory } from "./game/playerPerformance";

const activeAchievements = new Set(achievements.map(({ id }) => id));
// Older profile snapshots used the turn-based Cash Position award.
const achievementVersion = 2;

async function storeAwards(context: MutationContext, gameId: Id<"games">, userId: Id<"users">,
    earned: readonly string[], known: ReadonlySet<string>)
{
    const fresh = earned.filter((id) => !known.has(id));
    const announced = achievementNotifications(fresh);

    await Promise.all(fresh.map((achievement) =>
        context.db.insert("playerAchievements", { userId, gameId, achievement, seen: !announced.has(achievement) })));
}

async function earnedIds(context: QueryContext, userId: Id<"users">)
{
    const recorded = await context.db.query("playerAchievements")
        .withIndex("by_user", (q) => q.eq("userId", userId)).collect();

    return new Set(recorded.map(({ achievement }) => achievement).filter((id) => activeAchievements.has(id)));
}

export async function awardSingleAchievement(context: MutationContext, gameId: Id<"games">,
    userId: Id<"users">, achievement: Milestone)
{
    const existing = await context.db.query("playerAchievements").withIndex("by_user_achievement", (q) =>
        q.eq("userId", userId).eq("achievement", achievement)).first();
    if (!existing)
    {
        await context.db.insert("playerAchievements", { userId, gameId, achievement, seen: false });
    }
}

export async function awardLiveAchievements(context: MutationContext, game: Document_<"games">,
    seat: Document_<"players">, boardroomDouble = false)
{
    const { userId } = seat;
    if (!userId)
    {
        return;
    }

    const known = await earnedIds(context, userId);
    if (known.size >= achievements.length)
    {
        return;
    }

    const { earned } = await gamePerformance(context, game, seat, undefined, boardroomDouble);

    await storeAwards(context, game._id, userId, earned, known);
}

export async function awardGameAchievements(context: MutationContext, gameId: Id<"games">)
{
    const game = await context.db.get(gameId);
    if (!game)
    {
        return;
    }

    const history = await loadGameHistory(context, game);

    await Promise.all(history.seats.map(async (seat) =>
    {
        const { userId } = seat;
        if (!userId)
        {
            return;
        }

        const known = await earnedIds(context, userId);
        if (known.size >= achievements.length && game.status !== "finished")
        {
            return;
        }

        const performance = await gamePerformance(context, game, seat, history);

        await storeAwards(context, gameId, userId, performance.earned, known);

        if (performance.finalWorth !== null)
        {
            await context.db.insert("playerGameProfiles", {
                ...performance, playerId: seat._id, finalWorth: performance.finalWorth, achievementVersion,
            });
        }
    }));
}

async function profilePerformance(context: QueryContext, game: Document_<"games">, seat: Document_<"players">)
{
    if (game.status === "waiting")
    {
        return null;
    }

    if (game.status === "finished")
    {
        const cached = await context.db.query("playerGameProfiles").withIndex("by_player", (q) => q.eq("playerId", seat._id)).unique();
        if (cached)
        {
            const { finalWorth, rank, trades, stocks } = cached;
            const earned = cached.earned.filter((id) => activeAchievements.has(id));
            if (qualifiesForTenMillion(game.pack, finalWorth) && !earned.includes("classic-ten-million"))
            {
                earned.push("classic-ten-million");
            }

            if (cached.achievementVersion !== achievementVersion)
            {
                const [actions, periods] = await Promise.all([
                    context.db.query("gameActions").withIndex("by_actor", (q) => q.eq("actorPlayerId", seat._id)).collect(),
                    context.db.query("periodSummaries").withIndex("by_game_period", (q) => q.eq("gameId", game._id)).collect(),
                ]);
                if (marketMilestones(game, seat._id, actions, periods, [], finalWorth).has("cash-at-close"))
                {
                    earned.push("cash-at-close");
                }
            }

            return { finalWorth, rank, trades, stocks, earned };
        }
    }

    // Old Tech saves can contain hundreds of raw rounds and predate recorded interaction evidence.
    return gamePerformance(context, game, seat, await loadGameHistory(context, game, !legacyTechRounds(game)));
}

export const games = query({
    args: { paginationOpts: paginationOptsValidator },
    handler: async (context, { paginationOpts }) =>
    {
        const user = await currentUser(context);
        const seats = await context.db.query("players").withIndex("by_user", (q) => q.eq("userId", user._id))
            .order("desc").paginate(paginationOpts);
        const games = await Promise.all(seats.page.map(async (seat) =>
        {
            const game = await context.db.get(seat.gameId);
            if (!game)
            {
                return null;
            }

            const { code, status, pack = "classic", _creationTime: createdAt } = game;
            const performance = await profilePerformance(context, game, seat);

            return { code, status, createdAt, pack, performance };
        }));

        return { ...seats, page: games.filter((game) => game !== null) };
    },
});

export const details = query({
    args: {},
    handler: async (context) =>
    {
        const user = await currentUser(context);
        const engine = readEngine(context);
        const [classic, tech, earned] = await Promise.all([
            displayGameStocks(engine, { pack: "classic" }),
            displayGameStocks(engine, { pack: "tech" }),
            context.db.query("playerAchievements").withIndex("by_user", (q) => q.eq("userId", user._id)).collect(),
        ]);
        const stockNames = [...classic, ...tech].filter(({ display }) => display)
            .map(({ key, name }) => ({ key, name }));

        const currentAwards = earned.map(({ achievement }) => achievement).filter((id) => activeAchievements.has(id));

        return { stockNames, earned: currentAwards };
    },
});

export const recentStatuses = query({
    args: { codes: v.array(v.string()) },
    handler: async (context, { codes }) =>
    {
        await currentUser(context);

        if (codes.length > 64)
        {
            fail("Request at most 64 game statuses at a time");
        }

        const games = await Promise.all(codes.map((code) =>
            context.db.query("games").withIndex("by_code", (q) => q.eq("code", code)).unique()));

        return games.flatMap((game) => game
            ? [{ code: game.code, status: game.status, createdAt: game._creationTime }] : []);
    },
});

export const recordSpectating = mutation({
    args: { gameId: v.id("games") },
    handler: async (context, { gameId }) =>
    {
        const user = await currentUser(context);
        const game = await context.db.get(gameId);
        if (!game || game.status === "waiting")
        {
            return;
        }

        await awardSingleAchievement(context, gameId, user._id, spectatorAchievementId);
    },
});

export const notifications = query({
    args: { gameId: v.id("games") },
    handler: async (context, { gameId }) =>
    {
        const user = await currentUser(context);
        const awards = await context.db.query("playerAchievements").withIndex("by_user_game_seen", (q) =>
            q.eq("userId", user._id).eq("gameId", gameId).eq("seen", false)).collect();

        return awards.filter(({ achievement }) => activeAchievements.has(achievement))
            .map(({ _id, achievement }) => ({ id: _id, achievement }));
    },
});

export const markSeen = mutation({
    args: { awardId: v.id("playerAchievements") },
    handler: async (context, { awardId }) =>
    {
        const user = await currentUser(context);
        const award = await context.db.get(awardId);
        if (award?.userId === user._id && !award.seen)
        {
            await context.db.patch(awardId, { seen: true });
        }
    },
});
