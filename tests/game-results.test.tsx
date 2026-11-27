import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { GameResults } from "../src/GameResults";
import { api } from "../convex/_generated/api";
import { portfolioHistory } from "../src/portfolio-history";
import { stockHistory } from "../src/stock-history";
import { cashStockKey, chanceStockKey } from "../shared/chance-cards";
import { setup, skipDealtSuspensions } from "./game-setup";

it("shows ranked players, historical net worth and stock chart selectors", async () =>
{
    const { t, sam } = await setup();

    await sam.mutation(api.games.start, { code: "test" });
    const initial = await sam.query(api.board.get, { code: "test" });

    await t.run(async (context) =>
    {
        await context.db.patch(initial.game._id, { status: "finished" });
        await context.db.patch(initial.players[1]._id, { cash: 100_000,
            holdings: [{ stockKey: 8, quantity: 2000 }] });
    });
    const board = await sam.query(api.board.get, { code: "test" });
    const html = renderToStaticMarkup(<MemoryRouter><GameResults board={board} /></MemoryRouter>);

    expect(html).toContain("bob wins!");
    expect(html).toContain("Net worth £105,000");
    expect(html).toContain("Net worth over time");
    expect(html).toContain("Player net worth by round");
    expect(html).toContain("sam");
    expect(html).toContain(`Show ${board.stocks.find((stock) => stock.key === 8)?.name} price history`);
    expect(html).toContain("Starting value");
    expect(html).not.toContain("accordion-button");
    expect(html).not.toContain("portfolio-panes");
});

it("places trade and chance-card effects at their action or settlement time for players and spectators", async () =>
{
    const { t, sam, clients } = await setup();

    await sam.mutation(api.games.start, { code: "test" });

    const initial = await sam.query(api.board.get, { code: "test" });
    const loan = await t.run(async (context) =>
    {
        const insights = await context.db.query("playerInsights").withIndex("by_game_period",
            (q) => q.eq("gameId", initial.game._id).eq("period", 0)).collect();
        for (const card of insights.filter(({ stockKey }) => stockKey === cashStockKey))
        {
            await context.db.delete(card._id);
        }

        const card = { gameId: initial.game._id, period: 0, playerId: initial.player._id, resolved: false };

        await context.db.insert("playerInsights", { ...card, stockKey: cashStockKey, value: 0.1, description: "Cash +10%" });

        return await context.db.insert("playerInsights", {
            ...card, stockKey: chanceStockKey, chanceKind: "loan", value: 0, description: "Government Loan",
        });
    });
    for (let turn = 0; turn < 12; turn++)
    {
        const action = { code: "test", expectedTurn: turn, expectedPeriod: 0 };
        if (turn === 4)
        {
            await sam.mutation(api.trading.activateGovernmentLoan, { ...action, insightId: loan });
        }
        else
        {
            const quantity = turn === 0 ? 1000 : (turn === 8 ? -1000 : 0);
            const trade = quantity ? { stockKey: 8, quantity } : {};

            await clients[turn % 4].mutation(api.trading.play, { ...action, ...trade });
        }
    }

    await skipDealtSuspensions(sam, "test");
    await sam.mutation(api.rounds.next, { code: "test", expectedPeriod: 0 });
    const settled = await sam.query(api.board.get, { code: "test" });

    await t.run(async (context) =>
    {
        await context.db.patch(settled.game._id, { status: "finished" });
        await context.db.patch(settled.player._id, { cash: settled.player.cash + 1000 });
    });

    const board = await sam.query(api.board.get, { code: "test" });
    const spectator = await t.query(api.tv.board, { code: "test" });
    const history = portfolioHistory(board);
    const buyer = board.players.find((player) => player._id === settled.player._id)!;

    expect(spectator?.portfolioHistory).toEqual(board.portfolioHistory);
    expect(spectator?.portfolioEvents).toEqual(board.portfolioEvents);
    expect(history.boundaries.map(({ worth }) => worth[buyer._id])).toEqual([
        60_000, settled.players.find((player) => player._id === buyer._id)?.netWorth, buyer.netWorth,
    ]);
    const markers = history.markers.filter(({ playerId }) => playerId === buyer._id);
    const imageRoot = board.stocks.find((stock) => stock.key === 8)?.imagePath;

    expect(markers).toMatchObject([
        { position: 1 / 14, side: "buy", imageRoot, value: 60_000 },
        { position: 5 / 14, side: "card", label: "Government Loan", change: 10_000, value: 70_000 },
        { position: 9 / 14, side: "sell", imageRoot, value: 70_000 },
        { position: 1, label: "Cash cards at settlement", change: 7000, value: 77_000 },
    ]);
    expect(history.rows.filter(({ round }) => round === 5 / 14).map(({ worth }) => worth[buyer._id]))
        .toEqual([60_000, 70_000]);
    expect(history.rows.filter(({ round }) => round === 1).map(({ worth }) => worth[buyer._id]))
        .toEqual([70_000, 77_000]);
});

it("plots final price history and derives starting, maximum and minimum prices from settled rounds", async () =>
{
    const { sam } = await setup();
    const { game } = await sam.query(api.board.get, { code: "test" });

    game.priceHistory = [
        { period: 0, prices: [{ stockKey: 8, value: 2.5 }] },
        { period: 1, prices: [{ stockKey: 8, value: 1 }] },
        { period: 2, prices: [{ stockKey: 8, value: 8 }] },
    ];
    expect(stockHistory(game, 8)).toMatchObject({ start: 2.5, min: 1, max: 8 });
    expect(stockHistory(game, 8).points).not.toMatch(/NaN|Infinity/);
    game.priceHistory = [{ period: 0, prices: [{ stockKey: 8, value: 2.5 }] }];
    expect(stockHistory(game, 8).points).toBe("4,30");
});
