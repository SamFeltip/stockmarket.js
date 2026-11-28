import { expect, it } from "vitest";
import type { Doc as Document_, Id } from "../convex/_generated/dataModel";
import { interactionStrategies } from "../convex/game/achievementInteractions";
import { finishingStrategies, positionStrategies } from "../convex/game/achievementStrategies";
import type { Milestone } from "../shared/achievement-milestones";

const player = "player" as Id<"players">;
const rival = "rival" as Id<"players">;
const gameId = "game" as Id<"games">;
const stockKey = 8;
const quotes = [{ stockKey, value: 2.5 }];

function trade(actorPlayerId: Id<"players">, kind: "buy" | "sell" | "pass", quantity = 1000, period = 0)
{
    return {
        _id: "action" as Id<"gameActions">, _creationTime: 0, gameId, actorPlayerId, period, turn: 0,
        action: kind === "pass" ? { kind } : { kind, stockKey, quantity }, unitPrice: 2.5,
    } satisfies Document_<"gameActions">;
}

function settlement(period: number, own: number, other: number, down = false)
{
    return {
        _id: "period" as Id<"periodSummaries">, _creationTime: 0, gameId, period, opening: quotes, settled: quotes,
        netWorth: [{ playerId: player, value: own, before: own }, { playerId: rival, value: other, before: other }],
        achievementForecasts: [{ playerId: player, down: down ? [stockKey] : [], bankrupt: down ? [stockKey] : [] }],
    } satisfies Document_<"periodSummaries">;
}

const game = { _id: gameId, _creationTime: 0, code: "test", status: "finished", prices: quotes, tradeHistoryStart: 0,
    periodCount: 1, currentPeriod: 1, turn: 0, suspended: [] } satisfies Document_<"games">;
const seat = { _id: player, _creationTime: 0, gameId, cash: 75_000, holdings: [], active: true };

it("detects ordered trades, negative insights, and a full shareholder exit", () =>
{
    const actions = [
        trade(rival, "buy"), { ...trade(player, "buy", 2000), achievement: { allInStock: stockKey } },
        trade(rival, "sell"), trade(player, "sell", 2000),
        trade(player, "buy"), trade(rival, "buy"), trade(player, "sell"),
    ];
    const earned = new Set<Milestone>();

    interactionStrategies(earned, player, 2, actions, [settlement(0, 62_000, 61_000, true)], [], 0);
    expect([...earned]).toEqual(expect.arrayContaining(["peer-pressure", "copy-more", "bankruptcy-all-in", "tricked"]));
    expect(earned.has("holder-exodus")).toBe(false);
    earned.clear();
    interactionStrategies(earned, player, 2, actions.slice(0, 4), [settlement(0, 62_000, 61_000, true)], [], 0);
    expect(earned.has("holder-exodus")).toBe(true);
});

it("detects a rights-issue round trip and movement led by the first buyer", () =>
{
    const issue = { ...trade(player, "pass"), rightsStockKey: stockKey, rightsHeld: 1000,
        rightsIssueId: "rights" as Id<"playerInsights"> };
    const earned = new Set<Milestone>();

    interactionStrategies(earned, player, 2, [trade(player, "buy"), issue, trade(rival, "buy"), trade(player, "sell")],
        [settlement(0, 62_000, 61_000)], [], 0);
    expect([...earned]).toEqual(expect.arrayContaining(["rights-round-trip", "market-leader", "tricked"]));
});

it("uses the unfrozen quote and the targeted shareholders to qualify suspensions", () =>
{
    const suspension = {
        _id: "feed" as Id<"feed">, _creationTime: 0, gameId, period: 0, playerId: player, stockKey,
        title: "", message: "", imageRoot: "", colour: "", suspension: { targeted: [rival] },
    } satisfies Document_<"feed">;
    const earned = new Set<Milestone>();
    const market = { ...settlement(0, 67_000, 63_000), unsuspended: [{ stockKey, value: 0 }] };

    interactionStrategies(earned, player, 2, [trade(rival, "buy")], [market], [suspension], 0);
    expect([...earned]).toEqual(expect.arrayContaining(["suspend-friend", "suspend-save"]));
    expect(earned.has("suspend-empty")).toBe(false);
    earned.clear();
    interactionStrategies(earned, player, 2, [], [{ ...market, opening: market.unsuspended, unsuspended: quotes }],
        [{ ...suspension, suspension: {} }], 0);
    expect([...earned]).toEqual(expect.arrayContaining(["suspend-empty", "suspend-frozen-zero"]));
});

it("checks continuous position caps, Max evidence, final pass, price highs and lows, and the exact winning margin", () =>
{
    const actions = [
        { ...trade(player, "buy"), achievement: { maxed: true } },
        { ...trade(player, "sell"), achievement: { maxed: true, cashOnly: true } },
        trade(player, "pass"),
        trade(player, "pass", 0, 1), trade(player, "pass", 0, 1), trade(player, "pass", 0, 1),
    ];
    const earned = new Set<Milestone>();

    positionStrategies(earned, game, actions, seat, []);
    finishingStrategies(earned, game, seat, actions, [settlement(0, 62_000, 61_000), settlement(1, 65_000, 64_000)],
        [seat, { ...seat, _id: rival }], 65_000, 1);

    expect([...earned]).toEqual(expect.arrayContaining([
        "only-max", "coasting", "all-in-cash", "small-positions", "win-stock-8",
        "all-lows", "all-highs", "always-up", "win-by-thousand",
    ]));
});
