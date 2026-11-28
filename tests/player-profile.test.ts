import { expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { achievements } from "../shared/achievements";
import { roster } from "../../stockmarket-shared/src/npc-catalog";
import { setup } from "./game-setup";

const paginationOptions = { cursor: null, numItems: 8 };

it("awards authenticated players once for a successful trade and keeps the reward after dismissal", async () =>
{
    const { sam, bob, outsider } = await setup();
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game } = await sam.query(api.board.get, { code });
    const gameId = game._id;

    expect(await sam.query(api.profile.notifications, { gameId })).toEqual([]);
    await sam.mutation(api.trading.play, { code, expectedTurn: 0, expectedPeriod: 0, stockKey: 8, quantity: 1000 });

    const [award] = await sam.query(api.profile.notifications, { gameId });

    expect(award.achievement).toBe("first-buy");
    expect(await bob.query(api.profile.notifications, { gameId })).toEqual([]);
    await bob.mutation(api.profile.markSeen, { awardId: award.id });
    expect(await sam.query(api.profile.notifications, { gameId })).toEqual([award]);

    await sam.mutation(api.profile.markSeen, { awardId: award.id });
    expect(await sam.query(api.profile.notifications, { gameId })).toEqual([]);
    expect((await sam.query(api.profile.details, {})).earned).toContain("first-buy");
    expect((await outsider.query(api.profile.games, { paginationOpts: paginationOptions })).page).toEqual([]);

    await sam.mutation(api.games.create, { code: "second", periodCount: 5 });
    await bob.mutation(api.games.join, { code: "second" });
    await sam.mutation(api.games.start, { code: "second" });
    const second = await sam.query(api.board.get, { code: "second" });

    await sam.mutation(api.trading.play, { code: "second", expectedTurn: 0, expectedPeriod: 0, stockKey: 8, quantity: 1000 });
    expect(await sam.query(api.profile.notifications, { gameId: second.game._id })).toEqual([]);
    const { page } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

    expect(page.map(({ code: lobby }) => lobby)).toEqual(["second", "test"]);
    expect(page[0].createdAt).toBe(second.game._creationTime);
    expect(await outsider.query(api.profile.recentStatuses, { codes: ["second"] })).toEqual([
        { code: "second", status: "playing", createdAt: second.game._creationTime },
    ]);
    expect(page[0].performance).toMatchObject({ finalWorth: null, rank: null, trades: 1,
        stocks: [{ key: 8, purchases: 1 }] });
});

it("awards spectating once for a started game and does not count a waiting lobby", async () =>
{
    const { sam, outsider } = await setup();
    const { game } = await sam.query(api.board.get, { code: "test" });
    const gameId = game._id;

    await outsider.mutation(api.profile.recordSpectating, { gameId });
    expect(await outsider.query(api.profile.notifications, { gameId })).toEqual([]);

    await sam.mutation(api.games.start, { code: "test" });
    await outsider.mutation(api.profile.recordSpectating, { gameId });
    await outsider.mutation(api.profile.recordSpectating, { gameId });

    const awards = await outsider.query(api.profile.notifications, { gameId });

    expect(awards.map(({ achievement }) => achievement)).toEqual(["spectate"]);
    expect(await sam.query(api.profile.notifications, { gameId })).toEqual([]);
});

it("awards a completed pass period after settlement", async () =>
{
    const { t, sam, clients } = await setup(5, 2);
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game } = await sam.query(api.board.get, { code });
    for (let expectedTurn = 0; expectedTurn < 6; expectedTurn += 1)
    {
        await clients[expectedTurn % 2].mutation(api.trading.play, { code, expectedTurn, expectedPeriod: 0 });
    }

    await t.run(async (context) =>
    {
        const cards = await context.db.query("playerInsights")
            .withIndex("by_game_period", (q) => q.eq("gameId", game._id).eq("period", 0)).collect();
        for (const card of cards)
        {
            await context.db.delete(card._id);
        }
    });

    await sam.mutation(api.rounds.next, { code, expectedPeriod: 0 });
    const awards = await sam.query(api.profile.notifications, { gameId: game._id });

    expect(awards.map(({ achievement }) => achievement)).toEqual(expect.arrayContaining(["one-pass-period", "cash-period"]));
});

it("calculates historical results using the settled net worth and each play style's opening balance", async () =>
{
    const { t, sam } = await setup();
    const { game, player } = await sam.query(api.board.get, { code: "test" });

    await t.run(async (context) =>
    {
        await context.db.patch(game._id, { pack: "tech", status: "finished" });
        await context.db.patch(player._id, { periodStartRanking: 1 });
        await context.db.insert("periodSummaries", { gameId: game._id, period: game.currentPeriod,
            opening: game.prices, settled: game.prices,
            netWorth: [{ playerId: player._id, before: 3_000_000, value: 4_500_000 }] });
    });

    const { page: [history] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

    expect(history).toMatchObject({ pack: "tech", status: "finished", performance: { finalWorth: 4_500_000, rank: 1 } });
    expect(history.performance?.earned).toContain("profit-50");
    expect(history.performance?.earned).toContain("period-fifty");
    expect(history.performance?.earned).toContain("finish");
    expect(history.performance?.earned).not.toContain("double");
    expect(await sam.query(api.profile.notifications, { gameId: game._id })).toEqual([]);
    expect(new Set(achievements.map(({ id }) => id)).size).toBe(54 + roster.length);
    expect(new Set(achievements.map(({ icon }) => icon)).size).toBe(54 + roster.length);
});
