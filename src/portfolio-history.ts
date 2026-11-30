import { cashStock, chanceCards } from "../shared/chance-cards";
import { rulesForPack } from "../shared/packs";
import { lastItem } from "../shared/rules";
import { money } from "./shared";
import type { Board, Player } from "./display-types";
import { chartRoundCount, type ChartTrade } from "./price-history";

type Event = NonNullable<Board["portfolioEvents"]>[number];
type Worth = Record<string, number | undefined>;
type Side = "buy" | "sell" | "card";

interface StockWorthChange {
    stock: Board["stocks"][number];
    change: number;
    quote?: { before: number; after: number };
}

export interface PortfolioPoint {
    round: number;
    worth: Worth;
    stockMoves?: Record<string, StockWorthChange>;
}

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

// Trading occupies the first part of each period, with one slot per company reveal and cash last.
const revealStart = 0.6;
const cardNames = new Map(chanceCards.map(({ kind, name }) => [kind, name]));
const tradeKey = (id: string, period: number, stockKey?: number, quantity?: number) =>
    `${id}:${period}:${stockKey}:${quantity}`;
const tradeSide = (quantity?: number): Side => quantity ? (quantity > 0 ? "buy" : "sell") : "card";
const tradeDescription = (name: string, quantity: number) =>
    `${quantity > 0 ? "Bought" : "Sold"} ${Math.abs(quantity).toLocaleString("en-GB")} ${name} shares`;

function tradePlayerId(trade: ChartTrade, players: Player[])
{
    if (trade.playerId)
    {
        return trade.playerId;
    }

    // Older trades recorded the public name and portrait instead of the seat ID.
    const candidates = players.filter((player) =>
        player.name === trade.title && player.profileRoot === trade.imageRoot);

    return candidates.length === 1 ? candidates[0]._id : undefined;
}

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
    const finished = board.game.status === "finished";
    const lastRound = board.game.currentPeriod + 1;
    const { openingCash } = rulesForPack(board.game.pack);
    const snapshots = new Map(board.portfolioHistory?.map(({ round, netWorth }) =>
        [round, new Map(netWorth.map((entry) => [String(entry.playerId), entry]))]));
    const stocks = new Map(board.stocks.map((stock) => [stock.key, stock]));
    const visibleStocks = board.stocks.filter((stock) => stock.display);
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
    const rows: PortfolioPoint[] = [...boundaries];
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
            const position = period + revealStart * (event.turn + 1) / (board.players.length * 3 + 2);
            const previous = lastItem(rows)?.round ?? period;
            if (event.before !== event.after && position > previous)
            {
                opening[event.playerId] = event.before;
                // Keep the move close to its turn while giving it room to slope.
                rows.push({ round: (previous + 2 * position) / 3, worth: { ...opening } });
            }

            opening[event.playerId] = event.after;
            const point = { round: position, worth: { ...opening } };
            if (position === previous)
            {
                rows[rows.length - 1] = point;
            }
            else
            {
                rows.push(point);
            }

            const stock = event.stockKey === undefined ? undefined : stocks.get(event.stockKey);

            markers.push(eventMarker(event, position, board.players.length, stock));
        }

        if (!finished && round === lastRound)
        {
            const turn = board.game.turn ?? 0;
            const progress = revealStart * turn / (board.players.length * 3 + 2);
            const latest = lastItem(rows);
            const position = Math.max(period + progress, latest?.round ?? period);
            const worth = Object.fromEntries(board.players.map(({ _id, netWorth }) => [_id, netWorth]));
            if (latest?.round === position)
            {
                latest.worth = worth;
            }
            else
            {
                rows.push({ round: position, worth });
            }

            break;
        }

        if (Object.values(beforeSettlement).some((value) => value !== undefined))
        {
            rows.push({ round: period + revealStart, worth: beforeSettlement });
        }

        const stageLengths = Array.from(snapshot?.values() ?? [], ({ stockValues }) => stockValues?.length ?? 0);
        const stageCount = Math.max(0, ...stageLengths);
        for (let stage = 0; stage < stageCount; stage++)
        {
            const position = period + revealStart + (1 - revealStart) * (stage + 1) / (stageCount + 1);
            const worth = Object.fromEntries(board.players.map(({ _id }) =>
                [_id, snapshot?.get(_id)?.stockValues?.[stage]]));

            const stockMoves: Record<string, StockWorthChange> = {};
            for (const [playerId, entry] of snapshot ?? [])
            {
                const previous = stage === 0 ? entry.before : entry.stockValues?.[stage - 1];
                const current = worth[playerId];
                const quote = entry.stockQuotes?.[stage];
                const stock = quote ? stocks.get(quote.stockKey)
                    : (stageCount === visibleStocks.length ? visibleStocks[stage] : undefined);
                if (stock && previous !== undefined && current !== undefined && previous !== current)
                {
                    stockMoves[playerId] = { stock, change: current - previous, quote };
                }
            }

            rows.push({ round: position, worth, stockMoves });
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
                    change: entry.cashChange,
                    imageRoot: cashStock.imagePath, side: "card", label: "Cash cards at settlement",
                    detail: `Cash change ${changeLabel(entry.cashChange)}`,
                });
            }
        }
    }

    for (const [index, trade] of (board.trades ?? []).entries())
    {
        const stock = stocks.get(trade.stockKey);
        const playerId = tradePlayerId(trade, board.players);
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
        const position = Math.min(
            trade.period + revealStart * (trade.bargainRound ?? 2) / 4,
            lastItem(rows)?.round ?? 0,
        );
        const rightIndex = rows.findIndex((point) => point.round >= position);
        const left = rows[rightIndex - 1];
        const right = rows[rightIndex];
        const startValue = left?.worth[playerId];
        const endValue = right?.worth[playerId];
        const fraction = left && right ? (position - left.round) / (right.round - left.round) : 0;
        const value = startValue === undefined || endValue === undefined
            ? startValue ?? endValue : startValue + (endValue - startValue) * fraction;
        if (value !== undefined)
        {
            markers.push({
                id: `legacy-${index}`, playerId, round,
                position, bargain: trade.bargainRound,
                value, imageRoot: stock.imagePath, side: tradeSide(trade.quantity),
                label: trade.redemptionName ?? tradeDescription(stock.name, trade.quantity),
            });
        }
    }

    return {
        rows, boundaries, axisRounds: finished ? lastRound : chartRoundCount(board.game), markers,
        complete: boundaries.every(({ worth }) => board.players.every((player) => worth[player._id] !== undefined)),
    };
}

export const portfolioLineColour = (id: string, selectedId: string | null) => id === selectedId ? "#176dc1" : "#727b82";

export const seriesKey = (player: Player) => `worth.${player._id}`;
