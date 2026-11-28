import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { achievements, type AchievementFacts } from "../shared/achievements";
import { spectatorAchievementId } from "../shared/achievement-milestones";
import { addOpponentMilestones, marketMilestones } from "./game/achievementHistory";
import { rulesForPack } from "../shared/packs";
import { displayGameStocks } from "../../stockmarket-shared/src/engine/packRules";
import { publicSeats } from "../../stockmarket-shared/src/engine/legalActions";
import { mutation, query, type MutationCtx as MutationContext, type QueryCtx as QueryContext } from "./_generated/server";
import type { Doc as Document_, Id } from "./_generated/dataModel";
import { currentUser, fail, netWorth } from "./library";
import { readEngine } from "./engine";

async function gamePerformance(context: QueryContext, game: Document_<"games">, seat: Document_<"players">,
    cachedSeats?: Document_<"players">[])
{
    const finished = game.status === "finished";
    const [actions, feed, periods, finalSeats] = await Promise.all([
        context.db.query("gameActions").withIndex("by_actor", (q) => q.eq("actorPlayerId", seat._id)).collect(),
        context.db.query("feed").withIndex("by_player", (q) => q.eq("playerId", seat._id)).collect(),
        context.db.query("periodSummaries").withIndex("by_game_period", (q) => q.eq("gameId", game._id)).collect(),
        finished ? cachedSeats ?? context.db.query("players").withIndex("by_game", (q) => q.eq("gameId", game._id)).collect() : [],
    ]);
    const purchases = new Map<number, number>();
    let buys = 0;
    let sells = 0;
    let bought = 0;
    let largestBuy = 0;
    let cashCard = false;
    let rightsBought = false;
    let rightsOpened = false;
    let debenture = false;
    for (const { action, rightsIssueId } of actions)
    {
        switch (action.kind)
        {
            case "buy": {
                buys += 1;
                bought += action.quantity;
                largestBuy = Math.max(largestBuy, action.quantity);
                purchases.set(action.stockKey, (purchases.get(action.stockKey) ?? 0) + 1);
                rightsBought ||= rightsIssueId !== undefined;
                break;
            }
            case "sell": {
                sells += 1;
                break;
            }
            case "government-loan": {
                cashCard = true;
                break;
            }
            case "debenture": {
                debenture = true;
                break;
            }
            case "pass": {
                rightsOpened ||= rightsIssueId !== undefined;
                break;
            }
        }
    }

    const chaired = new Set(feed.flatMap((event) => event.roleAfter === "chairman" && event.stockKey !== undefined
        ? [event.stockKey] : [])).size;
    const director = feed.some((event) => event.roleAfter === "director");
    const openingCash = rulesForPack(game.pack).openingCash;
    const finalSummary = finished ? periods.find(({ period }) => period === game.currentPeriod) : undefined;
    const finalWorth = finished ? finalSummary?.netWorth?.find(({ playerId }) => playerId === seat._id)?.value
      ?? netWorth(seat, game) : null;
    let rank = finished ? seat.periodStartRanking ?? null : null;
    if (finished && (!finalSummary || rank === null))
    {
        rank = publicSeats(finalSeats.toSorted((a, b) => (a.seatOrder ?? 0) - (b.seatOrder ?? 0)), game)
            .find(({ id }) => id === seat._id)?.ranking ?? null;
    }

    let bestPeriodReturn = 0;
    let wasLast = false;
    for (const { period, netWorth: standings } of periods)
    {
        const own = standings?.find(({ playerId }) => playerId === seat._id);
        if (own?.before !== undefined && own.before > 0)
        {
            bestPeriodReturn = Math.max(bestPeriodReturn, (own.value - own.before) / own.before);
        }

        if (own && standings && standings.length > 1 && (!finished || period < game.currentPeriod))
        {
            wasLast ||= standings.every(({ playerId, value }) => playerId === seat._id || value > own.value);
        }
    }

    const milestones = marketMilestones(game, seat._id, actions, periods, feed, finalWorth);
    if (finalWorth !== null)
    {
        addOpponentMilestones(milestones, finalSeats, game, seat._id, finalWorth, finalSummary?.netWorth ?? []);
    }

    const facts: AchievementFacts = { buys, sells, bought, largestBuy, stocks: [...purchases.entries()]
        .map(([key, count]) => ({ key, purchases: count })), cashCard, rightsBought, rightsOpened, debenture,
    director, chaired, bestPeriodReturn, rank, wasLast, milestones,
    finalReturn: finalWorth === null ? null : finalWorth / openingCash };

    return { earned: achievements.filter(({ earned }) => earned(facts)).map(({ id }) => id),
        finalWorth, rank, trades: buys + sells, stocks: facts.stocks };
}

export async function awardGameAchievements(context: MutationContext, gameId: Id<"games">, playerId?: Id<"players">)
{
    const game = await context.db.get(gameId);
    if (!game)
    {
        return;
    }

    const allSeats = playerId ? undefined
        : await context.db.query("players").withIndex("by_game", (q) => q.eq("gameId", gameId)).collect();
    const seats = playerId ? [await context.db.get(playerId)] : allSeats ?? [];
    for (const seat of seats)
    {
        const userId = seat?.userId;
        if (!seat || !userId)
        {
            continue;
        }

        const recorded = await context.db.query("playerAchievements")
            .withIndex("by_user", (q) => q.eq("userId", userId)).collect();
        if (recorded.length >= achievements.length)
        {
            continue;
        }

        const { earned } = await gamePerformance(context, game, seat, allSeats);
        const known = new Set(recorded.map(({ achievement }) => achievement));
        for (const achievement of earned)
        {
            if (!known.has(achievement))
            {
                await context.db.insert("playerAchievements", { userId, gameId, achievement, seen: false });
            }
        }
    }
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
            const performance = status === "waiting" ? null : await gamePerformance(context, game, seat);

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

        return { stockNames, earned: earned.map(({ achievement }) => achievement) };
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

        const prior = await context.db.query("playerAchievements")
            .withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
        if (!prior.some(({ achievement }) => achievement === spectatorAchievementId))
        {
            await context.db.insert("playerAchievements", {
                userId: user._id, gameId, achievement: spectatorAchievementId, seen: false,
            });
        }
    },
});

export const notifications = query({
    args: { gameId: v.id("games") },
    handler: async (context, { gameId }) =>
    {
        const user = await currentUser(context);
        const awards = await context.db.query("playerAchievements").withIndex("by_user_game_seen", (q) =>
            q.eq("userId", user._id).eq("gameId", gameId).eq("seen", false)).collect();

        return awards.map(({ _id, achievement }) => ({ id: _id, achievement }));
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
