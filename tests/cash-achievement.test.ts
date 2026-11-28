import { expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { setup } from "./game-setup";

it("awards Cash Position only at period close and ignores the retired turn-based badge", async () =>
{
    const { t, sam, clients } = await setup(5, 2);
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game, user, player } = await sam.query(api.board.get, { code });
    const gameId = game._id;

    await t.run(async (context) =>
    {
        await context.db.insert("playerAchievements", {
            userId: user._id, gameId, achievement: "all-in-cash", seen: false,
        });
    });

    const notifications = async () => (await sam.query(api.profile.notifications, { gameId }))
        .map(({ achievement }) => achievement);

    expect(await notifications()).toEqual([]);
    expect((await sam.query(api.profile.details, {})).earned).not.toContain("all-in-cash");

    for (let period = 0; period <= 1; period += 1)
    {
        for (let turn = 0; turn < 6; turn += 1)
        {
            const trading = period === 0 ? turn === 2 : turn === 1;

            await clients[(turn + period) % 2].mutation(api.trading.play, {
                code, expectedTurn: turn, expectedPeriod: period,
                ...(trading && { stockKey: 8, quantity: period === 0 ? 1000 : -1000 }),
            });
        }

        expect(await notifications()).not.toContain("cash-at-close");
        await t.run(async (context) =>
        {
            const cards = await context.db.query("playerInsights")
                .withIndex("by_game_period", (q) => q.eq("gameId", gameId).eq("period", period)).collect();
            for (const card of cards)
            {
                await context.db.delete(card._id);
            }
        });
        await sam.mutation(api.rounds.next, { code, expectedPeriod: period });
        const summary = await t.run(async (context) => await context.db.query("periodSummaries")
            .withIndex("by_game_period", (q) => q.eq("gameId", gameId).eq("period", period)).unique());

        expect(summary?.netWorth?.find(({ playerId }) => playerId === player._id)?.cashAtClose).toBe(period === 1);
        expect((await notifications()).includes("cash-at-close")).toBe(period === 1);
    }

    await t.run(async (context) =>
    {
        await context.db.patch(gameId, { status: "finished" });
        const periods = await context.db.query("periodSummaries")
            .withIndex("by_game_period", (q) => q.eq("gameId", gameId)).collect();
        for (const period of periods)
        {
            await context.db.patch(period._id, {
                netWorth: period.netWorth?.map(({ cashAtClose: _cashAtClose, ...standing }) => standing),
            });
        }

        await context.db.insert("playerGameProfiles", {
            playerId: player._id, finalWorth: 60_000, rank: 1, trades: 2,
            stocks: [{ key: 8, purchases: 1 }], earned: ["all-in-cash", "first-sale"],
        });
    });
    const { page: [result] } = await sam.query(api.profile.games, { paginationOpts: { cursor: null, numItems: 8 } });

    expect(result.performance?.earned).toEqual(["first-sale", "cash-at-close"]);
});
