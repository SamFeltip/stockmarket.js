import { expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { setup } from "./game-setup";

for (const { name, worths, qualifies } of [
    { name: "stays at zero", worths: [10_000, 5000, 0, 0, 0], qualifies: true },
    { name: "improves while still bankrupt", worths: [10_000, 5000, 0, -100, -50], qualifies: true },
    { name: "stays flat above zero", worths: [10_000, 5000, 5000, 0, 0], qualifies: false },
    { name: "recovers from bankruptcy", worths: [10_000, 5000, 0, 0, 1], qualifies: false },
])
{
    it(`checks Managed Decline when net worth ${name}`, async () =>
    {
        const { t, sam } = await setup();
        const { game, player } = await sam.query(api.board.get, { code: "test" });

        await t.run(async (context) =>
        {
            await context.db.patch(game._id, { status: "finished", currentPeriod: worths.length - 1 });

            for (const [period, value] of worths.entries())
            {
                await context.db.insert("periodSummaries", { gameId: game._id, period,
                    opening: game.prices, settled: game.prices, netWorth: [{ playerId: player._id, value }] });
            }
        });

        const paginationOptions = { cursor: null, numItems: 8 };
        const { page: [history] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

        expect(history.performance?.earned.includes("always-down")).toBe(qualifies);
    });
}
