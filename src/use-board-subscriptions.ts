import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { useTradeHistory } from "./use-trade-history";

// Generated API properties return a new reference on each access.
const tradeHistoryQuery = api.tv.trades;

export function useBoardSubscriptions(
    gameId: Id<"games"> | undefined, period: number | undefined, subscribe: boolean,
    seatCount: number, start: number | undefined,
)
{
    const activeGameId = subscribe ? gameId : undefined;
    const cursor = useQuery(api.rounds.progress, activeGameId ? { gameId: activeGameId } : "skip");
    const trades = useTradeHistory(tradeHistoryQuery,
        activeGameId ? { gameId: activeGameId, seatCount, start } : undefined, period);

    return { cursor: cursor?.period === period ? cursor : undefined, trades,
        loading: Boolean(activeGameId && (cursor === undefined || trades === undefined)) };
}
