import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { GameResults } from "../src/GameResults";
import { Portfolio } from "../src/Portfolio";
import { api } from "../convex/_generated/api";
import { portfolioHistory } from "../src/portfolio-history";
import { chartRoundCount } from "../src/price-history";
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
    const [samSeat, bob] = board.players;
    const trade = { stockKey: 8, period: 0, bargainRound: 1 };

    board.trades = [
        { ...trade, playerId: bob._id, title: bob.name, imageRoot: bob.profileRoot, quantity: 1000 },
        { ...trade, playerId: samSeat._id, title: samSeat.name, imageRoot: samSeat.profileRoot, quantity: -2000 },
    ];
    const html = renderToStaticMarkup(<MemoryRouter><GameResults board={board} /></MemoryRouter>);

    expect(html).toContain("bob wins!");
    expect(html).toContain("Net worth £105,000");
    expect(html).not.toContain("Net worth over time");
    expect(html).toContain("Player net worth by round");
    expect(html).toContain("sam");
    expect(html).toContain(`Show ${board.stocks.find((stock) => stock.key === 8)?.name} price history`);
    expect(html).toContain("Starting value");
    expect(html).not.toContain("accordion-button");
    expect(html).not.toContain("portfolio-panes");
    expect(html).toContain("bob bought 1,000 shares");
    expect(html).toContain("sam sold 2,000 shares");
});

it("places trade and chance-card effects at their action or settlement time for players and spectators", async () =>
{
    const { t, sam, clients, outsider } = await setup();

    await sam.mutation(api.games.start, { code: "test" });

    const initial = await sam.query(api.board.get, { code: "test" });
    const initialHistory = await sam.query(api.board.livePortfolioHistory, { code: "test" });
    const opening = portfolioHistory({ ...initial, ...initialHistory });

    expect(opening.rows.map(({ round }) => round)).toEqual([0]);
    expect(opening.axisRounds).toBe(chartRoundCount(initial.game));
    await expect(outsider.query(api.board.livePortfolioHistory, { code: "test" })).rejects.toThrow("Join this game first");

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
            const playing = await sam.query(api.board.get, { code: "test", separateSubscriptions: true });
            const activity = await sam.query(api.board.livePortfolioHistory, { code: "test" });
            const live = portfolioHistory({ ...playing, ...activity });

            expect(live.axisRounds).toBe(opening.axisRounds);
            expect(live.boundaries.map(({ round }) => round)).toEqual([0]);
            expect(live.rows.at(-1)).toMatchObject({
                round: 0.25 * 5 / 14, worth: { [playing.player._id]: 70_000 },
            });
            expect(live.markers).toContainEqual(expect.objectContaining({ label: "Government Loan" }));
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
    const settledHistory = await sam.query(api.board.livePortfolioHistory, { code: "test" });
    const liveBoard = { ...settled, ...settledHistory };
    const nextPeriod = portfolioHistory(liveBoard);
    const otherPlayer = settled.players[1];
    const portfolio = renderToStaticMarkup(<Portfolio board={liveBoard} player={otherPlayer} />);

    expect(nextPeriod.axisRounds).toBe(opening.axisRounds);
    expect(nextPeriod.boundaries.map(({ round }) => round)).toEqual([0, 1]);
    expect(nextPeriod.rows.at(-1)?.round).toBe(1);
    expect(portfolio).toMatch(/>Portfolio<.*>Net Worth Over Time<.*>Net Worth</);
    expect(portfolio).toContain(`<th scope="col">${otherPlayer.name}</th>`);
    expect(portfolio).not.toContain(`<th scope="col">${settled.players[0].name}</th>`);

    await t.run(async (context) =>
    {
        await context.db.patch(settled.game._id, { status: "finished" });
        await context.db.patch(settled.player._id, { cash: settled.player.cash + 1000 });
    });

    const board = await sam.query(api.board.get, { code: "test", separateSubscriptions: true });
    const spectator = await t.query(api.tv.board, { code: "test", separateSubscriptions: true });
    const history = portfolioHistory(board);
    const buyer = board.players.find((player) => player._id === settled.player._id)!;

    expect(board.historyIncludesTrades).toBe(true);
    expect(spectator?.historyIncludesTrades).toBe(true);
    expect(board.trades).toHaveLength(2);
    expect(spectator?.trades).toEqual(board.trades);
    expect(spectator?.portfolioHistory).toEqual(board.portfolioHistory);
    expect(spectator?.portfolioEvents).toEqual(board.portfolioEvents);
    expect(history.boundaries.map(({ worth }) => worth[buyer._id])).toEqual([
        60_000, settled.players.find((player) => player._id === buyer._id)?.netWorth, buyer.netWorth,
    ]);
    const markers = history.markers.filter(({ playerId }) => playerId === buyer._id);
    const imageRoot = board.stocks.find((stock) => stock.key === 8)?.imagePath;

    expect(markers).toMatchObject([
        { position: 0.25 / 14, side: "buy", imageRoot, value: 60_000 },
        { position: 0.25 * 5 / 14, side: "card", label: "Government Loan", change: 10_000, value: 70_000 },
        { position: 0.25 * 9 / 14, side: "sell", imageRoot, value: 70_000 },
        { position: 1, label: "Cash cards at settlement", change: 7000, value: 77_000 },
    ]);
    const loanIndex = history.rows.findIndex(({ round }) => round === markers[1].position);

    expect(history.rows.slice(loanIndex - 1, loanIndex + 1).map(({ worth }) => worth[buyer._id]))
        .toEqual([60_000, 70_000]);
    expect(history.rows.find(({ round }) => round === 1)?.worth[buyer._id]).toBe(77_000);
    expect(history.rows.every(({ round }, index) => index === 0 || round > history.rows[index - 1].round)).toBe(true);
});

it("plots offsetting cards for each held company in reveal order", async () =>
{
    const { t, sam } = await setup();

    await sam.mutation(api.games.start, { code: "test" });
    const initial = await sam.query(api.board.get, { code: "test" });
    const playerId = initial.player._id;
    const companies = initial.stocks.filter((stock) => stock.display);
    const first = companies[0].key;
    const second = companies[1].key;

    await t.run(async (context) =>
    {
        const insights = await context.db.query("playerInsights").withIndex("by_game_period",
            (q) => q.eq("gameId", initial.game._id).eq("period", 0)).collect();
        for (const insight of insights)
        {
            await context.db.delete(insight._id);
        }

        await context.db.patch(initial.game._id, { status: "closed", periodCount: 0 });
        await context.db.patch(playerId, { holdings: [{ stockKey: first, quantity: 1000 },
            { stockKey: second, quantity: 2000 }] });
        const card = { gameId: initial.game._id, playerId, period: 0, description: "Price change", resolved: false };

        // Deal the second reveal first so insertion order cannot accidentally pass the test.
        await context.db.insert("playerInsights", { ...card, stockKey: second, value: 0.25 });
        await context.db.insert("playerInsights", { ...card, stockKey: first, value: 1 });
        await context.db.insert("playerInsights", { ...card, stockKey: second, value: -0.25 });
        await context.db.insert("playerInsights", { ...card, stockKey: first, value: -1 });
        await context.db.insert("playerInsights", { ...card, stockKey: companies[2].key, value: 1 });
    });

    const before = await sam.query(api.board.get, { code: "test" });
    const opening = before.players.find((player) => player._id === playerId)!.netWorth;

    await sam.mutation(api.rounds.next, { code: "test", expectedPeriod: 0 });
    const board = await sam.query(api.board.get, { code: "test" });
    const saved = board.portfolioHistory?.[0].netWorth.find((entry) => entry.playerId === playerId);
    const { rows } = portfolioHistory(board);
    const reveal = rows.filter(({ round }) => round > 0.25 && round < 1);
    const nonHolder = board.players.find((player) => player._id !== playerId)!;

    expect(saved).toMatchObject({ before: opening, value: opening, cashChange: 0 });
    expect(reveal.map(({ round }) => round)).toEqual([0.4, 0.55, 0.7, 0.85]);
    expect(reveal.map(({ worth }) => worth[playerId])).toEqual([opening + 1000, opening, opening + 500, opening]);
    expect(reveal.every(({ worth }) => worth[nonHolder._id] === nonHolder.netWorth)).toBe(true);
    const firstPrice = initial.game.prices.find(({ stockKey }) => stockKey === first)!.value;
    const secondPrice = initial.game.prices.find(({ stockKey }) => stockKey === second)!.value;

    expect(reveal[0].stockMoves?.[playerId]).toMatchObject({
        stock: { key: first }, change: 1000, quote: { before: firstPrice, after: firstPrice + 1 },
    });
    expect(reveal[1].stockMoves?.[playerId]).toMatchObject({
        stock: { key: first }, change: -1000, quote: { before: firstPrice + 1, after: firstPrice },
    });
    expect(reveal[2].stockMoves?.[playerId]).toMatchObject({
        stock: { key: second }, change: 500, quote: { before: secondPrice, after: secondPrice + 0.25 },
    });

    // Older summaries can use the recorded trades to recover holdings for offsetting cards.
    const legacy = { ...board, portfolioHistory: board.portfolioHistory?.map(({ round, netWorth }) => ({
        round, netWorth: netWorth.map((entry) => ({ ...entry,
            stockQuotes: entry.stockQuotes?.map(({ stockKey, before, after }) => ({ stockKey, before, after })),
        })),
    })), trades: [{ period: 0, stockKey: first, quantity: 1000, playerId, title: "", imageRoot: "", bargainRound: 1 },
        { period: 0, stockKey: second, quantity: 2000, playerId, title: "", imageRoot: "", bargainRound: 1 }] };

    expect(portfolioHistory(legacy).rows.filter(({ round }) => round > 0.25 && round < 1)).toEqual(reveal);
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
