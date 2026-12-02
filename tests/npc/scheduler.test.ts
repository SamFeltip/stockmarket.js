import { skipDealtSuspensions } from "../game-setup";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { setup } from "../game-setup";
import { buildNpcObservation } from "../../convex/npc/observation";
import { actionAnimationMs } from "../../shared/presentation";
import { decide, emptyMemory, roster } from "../../packages/npc-engine/src";

beforeEach(() =>
{
    vi.useFakeTimers();
});
afterEach(() =>
{
    vi.clearAllTimers();
    vi.useRealTimers();
});
describe("NPC scheduler and privacy", () =>
{
    const testPace = it.each([
        { pack: "classic", min: 800, max: 1800 },
        { pack: "frantic", min: 200, max: 500 },
    ] as const);

    testPace("uses the $pack NPC pace after the previous action animation", async ({ pack, min, max }) =>
    {
        const { t, sam } = await setup(5, 1);
        const code = "test";

        await sam.mutation(api.games.setPack, { code, pack });
        await sam.mutation(api.npc.lobby.add, { code, required: true });
        await sam.mutation(api.games.start, { code });
        await sam.mutation(api.trading.play, { code, expectedTurn: 0, expectedPeriod: 0 });
        const pending = (await t.run(async (context) => context.db.query("npcTurns").unique()))!;
        const delay = pending.due - pending.enqueuedAt;

        expect(delay).toBeGreaterThanOrEqual(actionAnimationMs + min);
        expect(delay).toBeLessThanOrEqual(actionAnimationMs + max);
        await vi.advanceTimersByTimeAsync(actionAnimationMs);
        expect((await sam.query(api.board.get, { code })).game.turn).toBe(1);
        await t.finishAllScheduledFunctions(vi.runAllTimers);
        expect((await sam.query(api.board.get, { code })).game.turn).toBe(2);
    });

    it("runs consecutive NPCs without a browser and stops at the human and reveal", async () =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await sam.mutation(api.npc.lobby.add, { code: "test" });
        await sam.mutation(api.npc.lobby.add, { code: "test" });
        await sam.mutation(api.games.start, { code: "test" });

        for (let action = 0; action < 3; action++)
        {
            const board = await sam.query(api.board.get, { code: "test" });

            await sam.mutation(api.trading.play, {
                code: "test",
                expectedTurn: board.game.turn,
                expectedPeriod: 0,
            });
            await t.finishAllScheduledFunctions(vi.runAllTimers);
        }

        const closed = await sam.query(api.board.get, { code: "test" });

        expect(closed.game.status).toBe("closed");
        expect(closed.game.turn).toBe(12);
        expect(
            await t.run(async (context) => (await context.db.query("gameActions").collect())
                .filter((event) => !event.rightsIssueId || event.action.kind !== "buy")),
        ).toHaveLength(12);
        expect(await t.run(async (context) => context.db.query("npcTurns").collect())).toHaveLength(
            0,
        );
        await skipDealtSuspensions(sam, "test");
        await sam.mutation(api.rounds.next, { code: "test", expectedPeriod: 0 });
        await t.finishAllScheduledFunctions(vi.runAllTimers);
        const rotated = await sam.query(api.board.get, { code: "test" });

        expect(rotated.game.currentPeriod).toBe(1);
        expect(rotated.game.turn).toBe(3);
        expect(rotated.game.currentPlayerId).toBe(rotated.player._id);
    });
    it("ignores duplicate and stale jobs and recovers overdue work with the same seed", async () =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await sam.mutation(api.npc.lobby.add, { code: "test" });
        await sam.mutation(api.games.start, { code: "test" });
        await sam.mutation(api.trading.play, { code: "test", expectedTurn: 0, expectedPeriod: 0 });
        const pending = (await t.run(async (context) => context.db.query("npcTurns").unique()))!;

        await t.run(async (context) => context.db.patch(pending._id, { due: Date.now() - 60_000 }));
        await t.mutation(internal.npc.recovery.sweep, {});
        const recovered = (await t.run(async (context) => context.db.get(pending._id)))!;

        expect(recovered.seed).toBe(pending.seed);
        expect(recovered.attempts).toBe(1);
        const job = { pendingId: pending._id, generation: pending.generation };

        await t.mutation(internal.npc.worker.run, job);
        const accepted = await sam.query(api.board.get, { code: "test" });

        await t.mutation(internal.npc.worker.run, job);
        expect(await sam.query(api.board.get, { code: "test" })).toEqual(accepted);
        expect(
            await t.run(async (context) => (await context.db.query("gameActions").collect())
                .filter((event) => !event.rightsIssueId || event.action.kind !== "buy")),
        ).toHaveLength(2);
        const stale = (await t.run(async (context) => context.db.query("npcTurns").unique()))!;

        await t.run(async (context) => context.db.patch(stale._id, { period: -1 }));
        await t.mutation(internal.npc.worker.run, {
            pendingId: stale._id,
            generation: stale.generation,
        });
        expect((await sam.query(api.board.get, { code: "test" })).game.turn).toBe(2);
    });
    it("uses a recorded normal pass after repeated failures and lets database-boundary failures roll back", async () =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await sam.mutation(api.games.start, { code: "test" });
        await sam.mutation(api.trading.play, { code: "test", expectedTurn: 0, expectedPeriod: 0 });
        const pending = (await t.run(async (context) => context.db.query("npcTurns").unique()))!;

        await t.run(async (context) =>
            context.db.delete((await context.db.query("gameCatalogs").unique())!._id),
        );
        const job = { pendingId: pending._id, generation: pending.generation };

        await expect(t.mutation(internal.npc.worker.run, job)).rejects.toThrow("has no saved deck");
        expect((await sam.query(api.board.get, { code: "test" })).game.turn).toBe(1);
        await t.run(async (context) => context.db.patch(pending._id, { attempts: 3 }));
        await t.mutation(internal.npc.worker.run, job);
        const trace = (await t.run(async (context) => context.db.query("npcTraces").unique()))!;

        expect(trace.action).toEqual({ kind: "pass" });
        expect(trace.diagnostic).toContain("Recovery fallback");
    });
    const testPrivacy = it.each(["classic", "frantic", "tech"] as const);

    testPrivacy("keeps opponents' private hands and engine state hidden in %s", async (pack) =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.games.setPack, { code: "test", pack });
        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await sam.mutation(api.games.start, { code: "test" });
        const board = await sam.query(api.board.get, { code: "test" });
        const npcId = board.players[1]._id;
        const observe = () =>
            t.run(async (context) =>
                buildNpcObservation(
                    context,
                    (await context.db.get(board.game._id))!,
                    (await context.db.get(npcId))!,
                ),
            );
        const before = await observe();

        await t.run(async (context) =>
        {
            const opponentCards = await context.db
                .query("playerInsights")
                .withIndex("by_player_period", (q) =>
                    q.eq("playerId", board.player._id).eq("period", 0),
                )
                .collect();

            expect(opponentCards.length).toBeGreaterThan(0);

            for (const card of opponentCards)
            {
                await context.db.patch(card._id, { value: card.value + 999, catalogCardId: `private:${card._id}` });
            }
        });
        const after = await observe();

        expect(after).toEqual(before);

        for (const { id: personality } of roster)
        {
            const profile = { personality };

            expect(decide(after, profile, emptyMemory(), "fair"), personality).toEqual(
                decide(before, profile, emptyMemory(), "fair"),
            );
        }

        const publicBoard = JSON.stringify(await sam.query(api.board.get, { code: "test" }));
        for (const secret of [
            "rosterSeed",
            "generation",
            "nextMemory",
            "credibility",
            "diagnostic",
            "queue",
            "observedThrough",
        ])
        {
            expect(publicBoard).not.toContain(`"${secret}"`);
        }

        expect(board.insights.length).toBeGreaterThan(0);
        expect(board.insights.every((card) => card.playerId === board.player._id)).toBe(true);
    });
    it("rejects a missing tradable deck stock before an NPC game starts", async () =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await t.run(async (context) =>
        {
            const stock = await context.db.query("stocks").withIndex("by_key", (q) => q.eq("key", 8)).unique();

            await context.db.patch(stock!._id, { display: false });
        });
        await expect(sam.mutation(api.games.start, { code: "test" })).rejects.toThrow("ordinary stocks to be tradable");
    });
});
