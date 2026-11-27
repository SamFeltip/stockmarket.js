import { cashStock, chanceCards } from "../shared/chance-cards";
import { rulesForPack } from "../shared/packs";
import { money } from "./shared";
import type { Board, Player } from "./display-types";

type Event = NonNullable<Board["portfolioEvents"]>[number];
type Worth = Record<string, number | undefined>;
type Side = "buy" | "sell" | "card";

export interface PortfolioMarker {
    id: string;
    playerId: string;
    round: number;
    position: number;
    value: number;
    change?: number;
    bargain?: number;
    imageRoot: string;
    side: Side;
    label: string;
    detail?: string;
}

export const netWorthLabel = (value: number) => `£${money(value)}`;

export const changeLabel = (value: number) => `${value < 0 ? "−" : "+"}${netWorthLabel(Math.abs(value))}`;

const cardNames = new Map(chanceCards.map(({ kind, name }) => [kind, name]));
const tradeKey = (id: string, period: number, stockKey?: number, quantity?: number) =>
    `${id}:${period}:${stockKey}:${quantity}`;
const tradeSide = (quantity?: number): Side => quantity ? (quantity > 0 ? "buy" : "sell") : "card";
const tradeDescription = (name: string, quantity: number) =>
    `${quantity > 0 ? "Bought" : "Sold"} ${Math.abs(quantity).toLocaleString("en-GB")} ${name} shares`;

function eventMarker(event: Event, position: number, playerCount: number, stock?: Board["stocks"][number]): PortfolioMarker
{
    const card = event.chanceKind && cardNames.get(event.chanceKind);
    const trade = stock && event.quantity ? tradeDescription(stock.name, event.quantity) : event.message;
    const cash = event.cashBonus === undefined ? undefined : `Cash received ${netWorthLabel(event.cashBonus)}`;

    return {
        id: event.id, playerId: event.playerId, round: event.period + 1, position,
        value: event.after, change: event.after - event.before,
        bargain: event.turn < playerCount * 3 ? Math.floor(event.turn / playerCount) + 1 : undefined,
        imageRoot: stock?.imagePath ?? cashStock.imagePath,
        side: tradeSide(event.quantity), label: card ?? trade,
        detail: cash ?? (card ? event.message : undefined),
    };
}

export function portfolioHistory(board: Board)
{
    const lastRound = board.game.currentPeriod + 1;
    const { openingCash } = rulesForPack(board.game.pack);
    const snapshots = new Map(board.portfolioHistory?.map(({ round, netWorth }) =>
        [round, new Map(netWorth.map((entry) => [String(entry.playerId), entry]))]));
    const stocks = new Map(board.stocks.map((stock) => [stock.key, stock]));
    const players = new Set(board.players.map(({ _id }) => _id));
    const eventsByPeriod = new Map<number, Event[]>();
    const recordedTrades = new Map<string, number>();
    for (const event of board.portfolioEvents ?? [])
    {
        if (!players.has(event.playerId) || event.period < 0 || event.period >= lastRound)
        {
            continue;
        }

        const periodEvents = eventsByPeriod.get(event.period) ?? [];
        const key = tradeKey(event.playerId, event.period, event.stockKey, event.quantity);

        periodEvents.push(event);
        eventsByPeriod.set(event.period, periodEvents);
        recordedTrades.set(key, (recordedTrades.get(key) ?? 0) + 1);
    }

    const start = Object.fromEntries(board.players.map(({ _id }) => [_id, openingCash]));
    const boundaries: { round: number; worth: Worth }[] = [{ round: 0, worth: start }];
    const rows = [...boundaries];
    const markers: PortfolioMarker[] = [];
    for (let round = 1; round <= lastRound; round++)
    {
        const period = round - 1;
        const events = [...eventsByPeriod.get(period) ?? []].sort((a, b) => a.turn - b.turn);
        const snapshot = snapshots.get(round);
        const beforeSettlement = Object.fromEntries(board.players.map(({ _id }) => [_id, snapshot?.get(_id)?.before]));
        const opening = { ...boundaries[period].worth };
        for (const event of events)
        {
            // Three bargains per seat, followed by room for end-of-period decisions and settlement.
            const position = period + (event.turn + 1) / (board.players.length * 3 + 2);

            opening[event.playerId] = event.before;
            rows.push({ round: position, worth: { ...opening } });
            opening[event.playerId] = event.after;
            rows.push({ round: position, worth: { ...opening } });
            const stock = event.stockKey === undefined ? undefined : stocks.get(event.stockKey);

            markers.push(eventMarker(event, position, board.players.length, stock));
        }

        if (Object.values(beforeSettlement).some((value) => value !== undefined))
        {
            rows.push({ round, worth: beforeSettlement });
        }

        const worth = Object.fromEntries(board.players.map(({ _id, netWorth }) =>
            [_id, round === lastRound ? netWorth : snapshot?.get(_id)?.value]));
        const boundary = { round, worth };

        boundaries.push(boundary);
        rows.push(boundary);

        for (const [playerId, entry] of snapshot ?? [])
        {
            if (entry.cashChange && worth[playerId] !== undefined)
            {
                markers.push({
                    id: `cash-${playerId}-${round}`, playerId, round, position: round, value: worth[playerId],
                    change: entry.before === undefined ? undefined : worth[playerId] - entry.before,
                    imageRoot: cashStock.imagePath, side: "card", label: "Cash cards at settlement",
                    detail: `Cash change ${changeLabel(entry.cashChange)}`,
                });
            }
        }
    }

    for (const [index, trade] of (board.trades ?? []).entries())
    {
        const stock = stocks.get(trade.stockKey);
        // Older records stored the public name and portrait instead of the seat ID.
        const candidates = trade.playerId ? [] : board.players.filter((player) =>
            player.name === trade.title && player.profileRoot === trade.imageRoot);
        const playerId = trade.playerId ?? (candidates.length === 1 ? candidates[0]._id : undefined);
        if (!stock || !playerId)
        {
            continue;
        }

        const key = tradeKey(playerId, trade.period, trade.stockKey, trade.quantity);
        const recorded = recordedTrades.get(key) ?? 0;
        if (recorded > 0)
        {
            recordedTrades.set(key, recorded - 1);
            continue;
        }

        const round = trade.period + 1;
        const fraction = (trade.bargainRound ?? 2) / 4;
        const startValue = boundaries[trade.period]?.worth[playerId];
        const endValue = boundaries[round]?.worth[playerId];
        const value = startValue === undefined || endValue === undefined
            ? startValue ?? endValue : startValue + (endValue - startValue) * fraction;
        if (value !== undefined)
        {
            markers.push({
                id: `legacy-${index}`, playerId, round,
                position: trade.period + fraction, bargain: trade.bargainRound,
                value, imageRoot: stock.imagePath, side: tradeSide(trade.quantity),
                label: trade.redemptionName ?? tradeDescription(stock.name, trade.quantity),
            });
        }
    }

    return {
        rows, boundaries, lastRound, markers,
        complete: boundaries.every(({ worth }) => board.players.every((player) => worth[player._id] !== undefined)),
    };
}

export const seriesKey = (player: Player) => `worth.${player._id}`;
