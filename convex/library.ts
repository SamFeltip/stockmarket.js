import { companyRoles, type CompanyRole } from "../shared/company-roles";
import * as engine from "../../stockmarket-shared/src/engine/library";
import { readEngine, runEngine, type Arguments } from "./engine";
import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { MutationCtx as MutationContext, QueryCtx as QueryContext } from "./_generated/server";
import type { Doc as Document_, Id } from "./_generated/dataModel";

export function fail(message: string): never
{
    throw new ConvexError(message);
}

export async function currentUser(context: QueryContext)
{
    const id = await getAuthUserId(context);
    const user = id ? await context.db.get(id) : null;

    return user ?? fail("Please log in");
}

export function normalizeCode(code: string)
{
    const normalized = code.trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,32}$/.test(normalized))
    {
        fail("Lobby code must contain 1–32 letters, numbers, hyphens or underscores");
    }

    return normalized;
}

export async function gameByCode(context: QueryContext, code: string)
{
    return await context.db.query("games").withIndex("by_code", (q) => q.eq("code", normalizeCode(code)))
        .unique() ?? fail("No game found!");
}

export function members(context: QueryContext, ...arguments_: Arguments<typeof engine.members>)
{
    return engine.members(readEngine(context), ...arguments_);
}

export async function member(context: QueryContext, code: string)
{
    const user = await currentUser(context);
    const game = await gameByCode(context, code);
    const player = await context.db.query("players").withIndex("by_game_user", (q) =>
        q.eq("gameId", game._id).eq("userId", user._id)).unique();
    if (!player?.active)
    {
        fail("Join this game first");
    }

    const seats = player.directorSince === undefined ? await members(context, game._id) : undefined;

    return { user, game, player: seats?.find((seat) => seat._id === player._id) ?? player, seats };
}

export function rolesByPlayer(seats: Document_<"players">[], stocks: { key: number }[])
{
    const roles = new Map<string, { stockKey: number; role: CompanyRole }[]>();
    for (const { key } of stocks)
    {
        for (const { playerId, role } of companyRoles(seats, key))
        {
            const existing = roles.get(playerId);
            const entry = { stockKey: key, role };
            if (existing)
            {
                existing.push(entry);
            }
            else
            {
                roles.set(playerId, [entry]);
            }
        }
    }

    return roles;
}

export function seedStocks(context: MutationContext)
{
    return runEngine(context, engine.seedStocks);
}

export function roundInsights(context: QueryContext, ...arguments_: Arguments<typeof engine.roundInsights>)
{
    return engine.roundInsights(readEngine(context), ...arguments_);
}

export function feedItem(context: MutationContext, ...arguments_: Arguments<typeof engine.feedItem>)
{
    return runEngine(context, (runtime) => engine.feedItem(runtime, ...arguments_));
}

export const netWorth = engine.netWorth;

export function revealCursor(context: QueryContext, gameId: Id<"games">)
{
    return context.db.query("revealCursors").withIndex("by_game", (q) => q.eq("gameId", gameId)).unique();
}

export async function revealProgress(context: QueryContext, game: Document_<"games">)
{
    const cursor = await revealCursor(context, game._id);

    return cursor?.period === game.currentPeriod ? { step: cursor.step, summary: cursor.summary } : game.revealProgress;
}

export interface TradeHistoryRange { from: number; before: number }

export function currentHistoryRange(game: Document_<"games">): TradeHistoryRange
{
    return { from: 0, before: game.currentPeriod + 1 };
}

type TradeRow = Document_<"feed"> & { stockKey: number; quantity: number };

async function legacyTradePositions(context: QueryContext, gameId: Id<"games">,
    trades: TradeRow[], seatCount?: number)
{
    const positions = new Map<Id<"feed">, { playerId: Id<"players">; bargainRound: number }>();
    const periods = new Set(trades.filter((trade) => trade.playerId === undefined
      || trade.bargainRound === undefined).map(({ period }) => period));
    if (periods.size === 0)
    {
        return positions;
    }

    const first = Math.min(...periods);
    const last = Math.max(...periods);
    const [actions, count] = await Promise.all([
        context.db.query("gameActions").withIndex("by_game_period_turn", (q) =>
            q.eq("gameId", gameId).gte("period", first).lte("period", last)).collect(),
        seatCount ?? context.db.query("players").withIndex("by_game", (q) => q.eq("gameId", gameId))
            .collect().then((seats) => seats.length),
    ]);
    if (count === 0)
    {
        return positions;
    }

    for (const period of periods)
    {
        const events = trades.filter((trade) => trade.period === period);
        const recorded = actions.filter((entry) => entry.period === period
          && (entry.action.kind === "buy" || entry.action.kind === "sell" || entry.action.kind === "debenture"));
        // Incomplete logs retain their public markers without guessing the actor or bargain.
        const matched = recorded.length === events.length && events.every((trade, index) =>
        {
            const { action, turn, actorPlayerId } = recorded[index];
            if (!("stockKey" in action) || action.stockKey !== trade.stockKey || turn < 0 || turn >= count * 3
              || (trade.playerId !== undefined && trade.playerId !== actorPlayerId))
            {
                return false;
            }

            return action.kind === "debenture" ? trade.debenturePayout !== undefined
                : trade.debenturePayout === undefined
                  && trade.quantity === (action.kind === "buy" ? 1 : -1) * action.quantity;
        });
        if (matched)
        {
            for (const [index, trade] of events.entries())
            {
                const { actorPlayerId, turn } = recorded[index];

                positions.set(trade._id, { playerId: actorPlayerId, bargainRound: Math.floor(turn / count) + 1 });
            }
        }
    }

    return positions;
}

async function chartHistory(context: QueryContext, gameId: Id<"games">, { from, before }: TradeHistoryRange,
    seatCount?: number, includePortfolio = false)
{
    // Period and the metadata on each row cover both old and new games without reading the changing game document.
    const feed = await context.db.query("feed").withIndex("by_game_period", (q) =>
        q.eq("gameId", gameId).gte("period", from).lt("period", before)).filter((q) =>
    {
        const trade = q.and(q.neq(q.field("quantity"), undefined), q.neq(q.field("quantity"), 0));

        return includePortfolio ? q.or(trade, q.neq(q.field("portfolio"), undefined)) : trade;
    }).collect();
    const tradeRows = feed.filter((item): item is TradeRow => item.stockKey !== undefined && Boolean(item.quantity));
    const positions = await legacyTradePositions(context, gameId, tradeRows, seatCount);
    const trades = tradeRows.map((item) =>
    {
        const { period, title, imageRoot, stockKey, quantity, debenturePayout, redemptionName } = item;
        const position = positions.get(item._id);

        return { period, title, imageRoot, stockKey, quantity,
            playerId: item.playerId ?? position?.playerId, bargainRound: item.bargainRound ?? position?.bargainRound,
            ...(debenturePayout !== undefined && { debenturePayout }), ...(redemptionName && { redemptionName }) };
    });
    const portfolioEvents = includePortfolio ? feed.flatMap((item) =>
    {
        const { _id: id, period, playerId, portfolio, stockKey, quantity, message, cashBonus } = item;

        return playerId && portfolio
            ? [{ id, period, playerId, ...portfolio, stockKey, quantity, message, cashBonus }] : [];
    }) : [];

    const purchase = feed.findLast((item) => (item.quantity ?? 0) > 0);

    return { trades, portfolioEvents,
        latestPurchase: purchase && { title: purchase.title, message: purchase.message } };
}

export async function tradeHistory(context: QueryContext, gameId: Id<"games">, range: TradeHistoryRange)
{
    return (await chartHistory(context, gameId, range)).trades;
}

type ChartHistory = Awaited<ReturnType<typeof chartHistory>>;

interface BoardHistory {
    trades: ChartHistory["trades"];
    latestPurchase?: ChartHistory["latestPurchase"];
    portfolioEvents?: ChartHistory["portfolioEvents"];
    portfolioHistory?: { round: number; netWorth: NonNullable<Document_<"periodSummaries">["netWorth"]> }[];
    historyIncludesTrades?: true;
}

export async function boardHistory(context: QueryContext, game: Document_<"games">, seatCount: number,
    separateSubscriptions?: boolean): Promise<BoardHistory>
{
    const range = currentHistoryRange(game);
    if (game.status !== "finished")
    {
        const history = separateSubscriptions ? undefined : await chartHistory(context, game._id, range, seatCount);

        return { trades: history?.trades ?? [], latestPurchase: history?.latestPurchase };
    }

    return portfolioChartHistory(context, game, seatCount);
}

export async function portfolioChartHistory(context: QueryContext, game: Document_<"games">, seatCount?: number)
{
    const range = currentHistoryRange(game);
    const [summaries, history] = await Promise.all([
        context.db.query("periodSummaries").withIndex("by_game_period", (q) => q.eq("gameId", game._id)).collect(),
        chartHistory(context, game._id, range, seatCount, true),
    ]);
    const portfolioHistory = summaries.flatMap(({ period, netWorth }) =>
        netWorth ? [{ round: period + 1, netWorth }] : []);

    return { ...history, portfolioHistory, historyIncludesTrades: true as const };
}
