import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { GameResults } from "../src/GameResults";
import { api } from "../convex/_generated/api";
import { portfolioHistory } from "../src/portfolio-history";
import { stockHistory } from "../src/stock-history";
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

it("records settled net worth and attributes stock-logo markers consistently for players and spectators", async () =>
{
    const { t, sam, clients } = await setup();

    await sam.mutation(api.games.start, { code: "test" });

    for (let turn = 0; turn < 12; turn++)
    {
        const trade = turn === 0 ? { stockKey: 8, quantity: 1000 } : {};

        await clients[turn % 4].mutation(api.trading.play, { code: "test", expectedTurn: turn, expectedPeriod: 0, ...trade });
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
    expect(history.rows[0].worth[buyer._id]).toBe(60_000);
    expect(history.rows[1].worth[buyer._id]).toBe(settled.players.find((player) => player._id === buyer._id)?.netWorth);
    expect(history.rows[2].worth[buyer._id]).toBe(buyer.netWorth);
    expect(history.trades.get(`${buyer._id}:1`)).toMatchObject([{
        playerId: buyer._id, stockKey: 8, quantity: 1000,
        imageRoot: board.stocks.find((stock) => stock.key === 8)?.imagePath,
    }]);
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
