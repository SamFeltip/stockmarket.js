import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { setup } from "../game-setup";
import { buildNpcObservation } from "../../convex/npc/observation";
import { decide, emptyMemory, roster } from "../../../stockmarket-shared/src/packages/npc-engine/src";
import { prepareNpcState, decideNpcTurn, fallbackNpcTurn, createNpcGameConfig } from "../../../stockmarket-shared/src/npc";
import { suspensionFixture } from "../suspension-setup";
import { previewRound } from "../../src/round-preview";
import { observation } from "./fixtures";

beforeEach(() => vi.useFakeTimers());
afterEach(() =>
{
    vi.clearAllTimers();
    vi.useRealTimers();
});

for (const entry of roster)
{
    it(`preserves ${entry.id} decisions and persisted state through the live worker`, async () =>
    {
        const { t, sam } = await setup(5, 1);

        await sam.mutation(api.npc.lobby.add, { code: "test", required: true });
        await sam.mutation(api.games.start, { code: "test" });
        await sam.mutation(api.trading.play, { code: "test", expectedPeriod: 0, expectedTurn: 0 });
        const pending = (await t.run(async (context) => context.db.query("npcTurns").unique()))!;
        const profile = { personality: entry.id };
        const input = await t.run(async (context) =>
        {
            await context.db.patch(pending.playerId, {
                controller: { kind: "npc", personality: entry.id },
            });

            return buildNpcObservation(context, (await context.db.get(pending.gameId))!,
                (await context.db.get(pending.playerId))!);
        });
        const expected = decide(input, profile, emptyMemory(), pending.seed);

        await t.mutation(internal.npc.worker.run, { pendingId: pending._id, generation: pending.generation });
        const trace = (await t.run(async (context) => context.db.query("npcTraces").unique()))!;
        const state = (await t.run(async (context) => context.db.query("npcStates")
            .withIndex("by_player", (query) => query.eq("playerId", pending.playerId)).unique()))!;

        expect(trace.action).toEqual(expected.action);
        expect(trace.reason).toBe(expected.reason);
        expect(trace.diagnostic).toBeUndefined();
        expect(state.memory).toBe(JSON.stringify(expected.nextMemory));
        expect(state.version).toBe(1);
    });
}

it("continues existing serialized memories and preserves state validation and fallback semantics", () =>
{
    const profile = { personality: "casey" } as const;
    const input = observation();
    const memory = decide(input, profile, emptyMemory(), "first").nextMemory;
    const saved = { memory: JSON.stringify(memory), version: 1 };
    const state = prepareNpcState(saved);
    const result = decideNpcTurn({ observation: input, profile }, state, "next", createNpcGameConfig("roster"));
    const expected = decide(input, profile, memory, "next");

    expect(result.action).toEqual(expected.action);
    expect(result.reason).toBe(expected.reason);
    expect(JSON.parse(result.state.memory)).toEqual(expected.nextMemory);
    expect(fallbackNpcTurn(state)).toMatchObject({ action: { kind: "pass" }, state, reason: "retain-cash" });
    expect(() => prepareNpcState({ ...saved, version: 99 })).toThrow("Unsupported NPC memory version");
    expect(() => prepareNpcState({ memory: "invalid-json", version: 1 })).toThrow();
    expect(prepareNpcState({ memory: "invalid-json", version: 99 }, true)).toEqual(prepareNpcState(null));

    for (const versions of [null, { engineVersion: 99, tuningVersion: 1 }, { engineVersion: 1, tuningVersion: 99 }])
    {
        expect(() => decideNpcTurn({ observation: input, profile }, state, "next", versions))
            .toThrow("Unsupported pinned engine version");
    }
});

const defensiveSuspensionTest = it.each([
    { personality: "jamie", suspended: [12] },
    { personality: "jane", suspended: [12] },
    { personality: "sophie", suspended: [12] },
    { personality: "frankie", suspended: [] },
] as const);

defensiveSuspensionTest("$personality handles a rival's rising stock when holding only cash", async ({ personality, suspended }) =>
{
    const { t, sam, board, bobCard } = await suspensionFixture();
    const [rival, owner, ...otherPlayers] = board.players;
    const opening = board.game.prices.find(({ stockKey }) => stockKey === 12)!.value;

    await t.run(async (context) =>
    {
        await context.db.patch(owner._id, {
            controller: { kind: "npc", personality }, userId: undefined, cash: 20_000, holdings: [],
        });
        await context.db.patch(rival._id, {
            cash: 21_000 - opening * 2000, holdings: [{ stockKey: 12, quantity: 2000 }],
        });

        for (const player of otherPlayers)
        {
            await context.db.patch(player._id, { cash: 10_000, holdings: [] });
        }
    });

    const before = await sam.query(api.board.get, { code: "test" });

    expect(previewRound(before, before.insights, []).players.find((player) => player._id === owner._id)?.ranking)
        .toBe(2);
    await sam.mutation(api.rounds.beginSuspensions, { code: "test", expectedPeriod: 1 });
    await t.mutation(internal.npc.suspensions.run, { gameId: board.game._id, insightId: bobCard });
    const after = await sam.query(api.board.get, { code: "test" });

    const preview = previewRound(after, after.insights, after.game.suspended);

    expect(after.game.suspended).toEqual(suspended);
    expect(preview.players.find((player) => player._id === owner._id)?.ranking).toBe(suspended.length > 0 ? 1 : 2);
    expect(after.insights.find((card) => card._id === bobCard)).toMatchObject({ used: true, resolved: true });
});
