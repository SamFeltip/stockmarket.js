import { useMemo } from "react";
import { useQueries } from "convex/react";
import type { FunctionReference } from "convex/server";

type HistoryArguments<GameId extends string> = Readonly<{
    gameId: GameId; seatCount: number; start?: number; range?: { from: number; before: number };
}>;

const periodsPerQuery = 4;

export function useTradeHistory<GameId extends string, Trade>(
    query: FunctionReference<"query", "public", HistoryArguments<GameId>, Trade[]>,
    history: Omit<HistoryArguments<GameId>, "range"> | undefined,
    currentPeriod: number | undefined,
)
{
    const { gameId, seatCount, start } = history ?? {};
    const pageStart = Math.floor((currentPeriod ?? 0) / periodsPerQuery) * periodsPerQuery;
    const queries = useMemo(() => gameId && seatCount !== undefined
        ? tradeHistoryRequests(query, { gameId, seatCount, start }, pageStart)
        : {}, [gameId, pageStart, query, seatCount, start]);
    const results = useQueries(queries) as Record<string, Trade[] | Error | undefined>;

    return useMemo(() =>
    {
        const keys = Object.keys(queries);
        if (keys.length === 0)
        {
            return;
        }

        const trades: Trade[] = [];
        for (const key of keys)
        {
            const page = results[key];
            if (page instanceof Error)
            {
                throw page;
            }

            if (page === undefined)
            {
                return;
            }

            trades.push(...page);
        }

        return trades;
    }, [queries, results]);
}

export function tradeHistoryRequests<GameId extends string, Trade>(
    query: FunctionReference<"query", "public", HistoryArguments<GameId>, Trade[]>,
    history: HistoryArguments<GameId>,
    currentPeriod: number,
)
{
    if (history.start !== 0)
    {
        return { history: { query, args: history } };
    }

    // Open a new range only when play reaches it, keeping existing subscriptions stable.
    return Object.fromEntries(Array.from({ length: Math.floor(currentPeriod / periodsPerQuery) + 1 }, (_, index) =>
    {
        const from = index * periodsPerQuery;

        return [String(from), { query, args: { ...history, range: { from, before: from + periodsPerQuery } } }];
    }));
}
