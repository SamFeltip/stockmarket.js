import { expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { makeFunctionReference } from "convex/server";
import { tradeHistoryRequests, useTradeHistory } from "../src/use-trade-history";

const trades = makeFunctionReference<"query", {
    gameId: string; seatCount: number; start?: number; range?: { from: number; before: number };
}, string[]>("tv:trades");

it("opens stable trade-history ranges as play reaches them", () =>
{
    const history = { gameId: "game", seatCount: 6, start: 0 };
    const opening = tradeHistoryRequests(trades, history, 0);

    expect(opening).toEqual(tradeHistoryRequests(trades, history, 3));
    expect(Object.values(opening).map(({ args }) => args.range)).toEqual([{ from: 0, before: 4 }]);
    expect(Object.values(tradeHistoryRequests(trades, history, 4)).map(({ args }) => args.range))
        .toEqual([{ from: 0, before: 4 }, { from: 4, before: 8 }]);
    const requests = Object.values(tradeHistoryRequests(trades, history, 17));

    expect(requests.map(({ args }) => args.range)).toEqual([
        { from: 0, before: 4 }, { from: 4, before: 8 }, { from: 8, before: 12 },
        { from: 12, before: 16 }, { from: 16, before: 20 },
    ]);
});

const testOldHistory = it.each([undefined, 4]);

testOldHistory("keeps a single history query for existing saves with cutoff %s", (start) =>
{
    const history = { gameId: "game", seatCount: 6, start };

    expect(tradeHistoryRequests(trades, history, 47)).toEqual({ history: { query: trades, args: history } });
});

vi.mock("convex/react", () => ({ useQueries: () => ({}) }));

it("uses the results board's trades when live history is skipped", () =>
{
    function FinishedResults()
    {
        const live = useTradeHistory(trades, undefined, 9);

        return createElement("span", {}, (live ?? ["Final trade"]).join(", "));
    }

    expect(renderToStaticMarkup(createElement(FinishedResults))).toContain("Final trade");
});
