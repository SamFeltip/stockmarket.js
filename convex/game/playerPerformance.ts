import type { Doc as Document_ } from "../_generated/dataModel";
import type { QueryCtx as QueryContext } from "../_generated/server";
import { achievements, type AchievementFacts } from "../../shared/achievements";
import { rulesForPack } from "../../shared/packs";
import { publicSeats } from "../../../stockmarket-shared/src/engine/legalActions";
import { netWorth } from "../library";
import { addOpponentMilestones, marketMilestones } from "./achievementHistory";
import { interactionStrategies } from "./achievementInteractions";
import { finishingStrategies, positionStrategies } from "./achievementStrategies";
import { boardroomDoubles } from "./boardroomDouble";

export async function loadGameHistory(context: QueryContext, game: Document_<"games">, includeOpponentTrades = true)
{
    const [actions, periods, seats] = await Promise.all([
        includeOpponentTrades
            ? context.db.query("gameActions").withIndex("by_game_period_turn", (q) => q.eq("gameId", game._id)).collect()
            : undefined,
        context.db.query("periodSummaries").withIndex("by_game_period", (q) => q.eq("gameId", game._id)).collect(),
        context.db.query("players").withIndex("by_game", (q) => q.eq("gameId", game._id)).collect(),
    ]);

    const doubleChairs = boardroomDoubles(seats, game.tradeHistoryStart === 0 ? actions : undefined);

    return { actions, periods, seats, doubleChairs };
}

type GameHistory = Awaited<ReturnType<typeof loadGameHistory>>;

export async function gamePerformance(context: QueryContext, game: Document_<"games">, seat: Document_<"players">,
    history?: GameHistory, boardroomDouble = false)
{
    const finished = game.status === "finished";
    const [actions, feed] = await Promise.all([
        history?.actions?.filter(({ actorPlayerId }) => actorPlayerId === seat._id)
            .toSorted((a, b) => a._creationTime - b._creationTime)
            ?? context.db.query("gameActions").withIndex("by_actor", (q) => q.eq("actorPlayerId", seat._id)).collect(),
        history
            ? context.db.query("feed").withIndex("by_player", (q) => q.eq("playerId", seat._id)).collect() : [],
    ]);
    const periods = history?.periods ?? [];
    const finalSeats = history?.seats ?? [];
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
        ? [event.stockKey] : []));
    for (const { action, achievement } of actions)
    {
        if (achievement?.roleAfter === "chairman" && "stockKey" in action)
        {
            chaired.add(action.stockKey);
        }
    }

    const director = feed.some((event) => event.roleAfter === "director")
      || actions.some(({ achievement }) => achievement?.roleAfter === "director");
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

    // Live evaluations only read this player's actions. Archived gameplay has full settlements and feed events.
    const events = history ? feed : actions.flatMap(({ period, turn, achievement }) =>
    {
        const { beforeWorth, afterWorth } = achievement ?? {};

        return beforeWorth === undefined || afterWorth === undefined ? []
            : [{ period, portfolio: { turn, before: beforeWorth, after: afterWorth } }];
    });
    const milestones = marketMilestones(game, seat._id, actions, periods, events, finalWorth, !history);

    positionStrategies(milestones, game, actions, seat, feed);

    if (history?.actions)
    {
        interactionStrategies(milestones, seat._id, finalSeats.length, history.actions, periods, feed,
            game.tradeHistoryStart);
    }

    if (finalWorth !== null)
    {
        addOpponentMilestones(milestones, finalSeats, game, seat._id, finalWorth, finalSummary?.netWorth ?? []);
        finishingStrategies(milestones, game, seat, actions, periods, finalSeats, finalWorth, rank);
    }

    const facts: AchievementFacts = { buys, sells, bought, largestBuy, stocks: [...purchases.entries()]
        .map(([key, count]) => ({ key, purchases: count })), cashCard, rightsBought, rightsOpened, debenture,
    director, chaired: chaired.size, boardroomDouble: boardroomDouble || (history?.doubleChairs.has(seat._id) ?? false),
    bestPeriodReturn, rank, wasLast, milestones,
    finalReturn: finalWorth === null ? null : finalWorth / openingCash };

    return { earned: achievements.filter(({ earned }) => earned(facts)).map(({ id }) => id),
        finalWorth, rank, trades: buys + sells, stocks: facts.stocks };
}
