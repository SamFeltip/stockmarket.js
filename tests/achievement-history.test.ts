import { expect, it } from "vitest";
import type { Id, Doc as Document_ } from "../convex/_generated/dataModel";
import type { Action, Summary } from "../convex/game/achievementTrades";
import { addOpponentMilestones, marketMilestones } from "../convex/game/achievementHistory";
import type { Milestone } from "../shared/achievement-milestones";
import { roster } from "../../stockmarket-shared/src/npc-catalog";

const stockKey = 8;
const sam = "sam" as Id<"players">;
const rival = "rival" as Id<"players">;
const members = (period: number, value: number, other: number, opening = 2.5, closing = 2.5): Summary => ({
    period, opening: [{ stockKey, value: opening }], settled: [{ stockKey, value: closing }],
    netWorth: [{ playerId: sam, value }, { playerId: rival, value: other }],
});
const action = (period: number, kind: "buy" | "sell" | "pass", quantity = 1000): Action => ({
    period, action: kind === "pass" ? { kind } : { kind, stockKey, quantity }, unitPrice: 2.5,
});
const passes = (period: number) => Array.from({ length: 3 }, () => action(period, "pass"));

function milestones(actions: Action[], periods: Summary[], pack: Document_<"games">["pack"] = "classic")
{
    return marketMilestones({ pack, tradeHistoryStart: 0, currentPeriod: periods.length - 1 },
        sam, actions, periods, [], periods.at(-1)?.netWorth?.[0].value ?? null);
}

it("tracks continuous holdings, FIFO sales, bankruptcy, and a recovery above the purchase price", () =>
{
    const start = [action(0, "buy"), action(0, "pass"), action(0, "pass")];
    const periods = [members(0, 57_500, 60_000, 2.5, 0), members(1, 57_500, 60_000, 0, 0),
        members(2, 57_500, 60_000, 0, 0), members(3, 60_500, 60_000, 0, 3)];
    const history = [...start, ...passes(1), ...passes(2), ...passes(3)];
    const earned = milestones(history, periods);

    expect([...earned]).toEqual(expect.arrayContaining([
        "bankrupt", "bankrupt-three", "bankrupt-rebound", "three-period-hold", "one-pass-period", "two-pass-periods", "top-earner",
    ]));
    expect(earned.has("short-holds")).toBe(false);

    history.splice(3, 1, { period: 1, action: {
        kind: "debenture", stockKey, insightId: "claim" as Id<"playerInsights">,
    } });
    expect(milestones(history, periods).has("bankrupt-rebound")).toBe(false);
    expect(milestones(history, periods).has("short-holds")).toBe(true);
});

it("requires real passes, recognizes both trade orders, and distinguishes the two cash achievements", () =>
{
    const rightsPass = { ...action(0, "pass"), rightsIssueId: "card" as Id<"playerInsights"> };
    const earned = milestones([action(0, "buy"), action(0, "sell"), action(0, "buy"),
        action(1, "sell"), action(1, "pass"), action(1, "pass"), ...passes(2)], [
        members(0, 60_000, 60_000), members(1, 66_000, 65_000), members(2, 72_000, 69_000),
    ]);

    expect([...earned]).toEqual(expect.arrayContaining(["buy-sell", "sell-buy", "cash-period", "cash-top-earner"]));
    expect(earned.has("two-pass-periods")).toBe(false);
    expect(milestones([rightsPass, action(0, "pass"), action(0, "pass")],
        [members(0, 60_000, 60_000)]).has("one-pass-period")).toBe(false);

    const tied = milestones(passes(0), [members(0, 66_000, 66_000)]);

    expect(tied.has("top-earner")).toBe(false);
    expect(tied.has("cash-period")).toBe(true);
    expect(tied.has("cash-top-earner")).toBe(false);
});

it("tracks the order of extreme net worth and limits the single-million reward to Classic", () =>
{
    const periods = [members(0, 1_000_000, 60_000), members(1, 1000, 60_000), members(2, 0, 60_000)];

    expect([...milestones([], periods)]).toEqual(expect.arrayContaining([
        "classic-million", "million-crash", "low-worth", "zero-worth", "zero-and-million",
    ]));
    expect(milestones([], [members(0, 0, 60_000), members(1, 1_000_000, 60_000)], "frantic").has("million-crash")).toBe(false);
    expect(milestones([], periods, "tech").has("classic-million")).toBe(false);
});

it("awards a full TV table of NPCs or humans and requires first place for NPC wins", () =>
{
    const gameId = "game" as Id<"games">;
    const game = { _id: gameId, _creationTime: 0, code: "test", status: "finished", prices: [], tvTokenHash: "tv",
        periodCount: 5, currentPeriod: 5, turn: 0, suspended: [] } satisfies Document_<"games">;
    const seat = { _id: sam, _creationTime: 0, gameId, cash: 75_000, holdings: [], active: true };
    const earned = new Set<Milestone>();
    const npcs = roster.slice(0, 5).map(({ id }, index) => ({
        ...seat, _id: id as Id<"players">, cash: index ? 50_000 : 75_000, controller: { kind: "npc" as const, personality: id },
    }));

    addOpponentMilestones(earned, [seat, ...npcs], game, sam, 2);
    expect([...earned]).toEqual(expect.arrayContaining(["npc-only", "five-npcs", "full-table", "tv-game"]));
    expect([...earned].filter((id) => id.startsWith("beat-"))).toEqual([]);
    expect(earned.has("multiplayer")).toBe(false);
    earned.clear();

    addOpponentMilestones(earned, [seat, ...npcs], game, sam, 1);
    expect([...earned].filter((id) => id.startsWith("beat-")))
        .toEqual(npcs.map(({ controller }) => `beat-${controller.personality}`));
    earned.clear();
    const humans = npcs.map(({ controller, ...human }) => ({ ...human, userId: controller.personality as Id<"users"> }));

    addOpponentMilestones(earned, [seat, ...humans], game, sam, 1);
    expect([...earned]).toEqual(expect.arrayContaining(["multiplayer", "five-humans", "full-table"]));
    expect(earned.has("five-npcs")).toBe(false);
    expect([...earned].filter((id) => id.startsWith("beat-"))).toEqual([]);
});
