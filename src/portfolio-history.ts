import { rulesForPack } from "../shared/packs";
import { money } from "./shared";
import type { Board, Player } from "./display-types";
import type { ChartTrade } from "./price-history";

export const netWorthLabel = (value: number) => `£${money(value)}`;

export function portfolioHistory(board: Board)
{
    const lastRound = board.game.currentPeriod + 1;
    const { openingCash } = rulesForPack(board.game.pack);
    const snapshots = new Map(board.portfolioHistory?.map(({ round, netWorth }) =>
        [round, new Map(netWorth.map(({ playerId, value }) => [String(playerId), value]))]));
    const stocks = new Map(board.stocks.map((stock) => [stock.key, stock]));
    const trades = new Map<string, ChartTrade[]>();
    for (const trade of board.trades ?? [])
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

        const key = `${playerId}:${trade.period + 1}`;
        const markers = trades.get(key) ?? [];

        markers.push({ ...trade, imageRoot: stock.imagePath, title: stock.name });
        trades.set(key, markers);
    }

    const rows = Array.from({ length: lastRound + 1 }, (_, round) =>
    {
        const worth = Object.fromEntries(board.players.map((player) => [player._id,
            round === lastRound ? player.netWorth
                : (round === 0 ? openingCash : snapshots.get(round)?.get(player._id))]));

        return { round, worth };
    });

    return {
        rows, lastRound, trades,
        complete: rows.every(({ worth }) => board.players.every((player) => worth[player._id] !== undefined)),
    };
}

export const seriesKey = (player: Player) => `worth.${player._id}`;
