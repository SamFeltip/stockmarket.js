import { expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { achievementNotifications, achievements, achievementTiers } from "../shared/achievements";
import { achievementStocks } from "../shared/achievement-strategies";
import { roster } from "../../stockmarket-shared/src/npc-catalog";
import { setup } from "./game-setup";

const paginationOptions = { cursor: null, numItems: 8 };

it("announces the highest new purchase, sale, and negative-insight achievements independently", () =>
{
    const announced = achievementNotifications([
        "three-stocks", "large-buy", "spread-bets",
        "buy-sell", "same-price-sale", "first-sale",
        "holder-exodus", "hold-declining", "peer-pressure",
        "ten-trades", "three-trades", "all-in-stock",
    ]);

    expect(announced).toEqual(new Set(["three-stocks", "same-price-sale", "holder-exodus", "ten-trades", "all-in-stock"]));
});

it("announces Against the Forecast over All In when both unlock together", () =>
{
    const announced = achievementNotifications(["all-in-stock", "bankruptcy-all-in", "holder-exodus"]);

    expect(announced).toEqual(new Set(["bankruptcy-all-in"]));
});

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

it("announces Big Order alone when a first purchase unlocks both purchase milestones", async () =>
{
    const { sam } = await setup();
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game } = await sam.query(api.board.get, { code });

    await sam.mutation(api.trading.play, { code, expectedTurn: 0, expectedPeriod: 0, stockKey: 8, quantity: 10_000 });

    const awards = await sam.query(api.profile.notifications, { gameId: game._id });
    const { earned } = await sam.query(api.profile.details, {});

    expect(awards.map(({ achievement }) => achievement)).toEqual(["large-buy"]);
    expect(earned).toEqual(expect.arrayContaining(["first-buy", "large-buy"]));

    await sam.mutation(api.profile.markSeen, { awardId: awards[0].id });
    expect(await sam.query(api.profile.notifications, { gameId: game._id })).toEqual([]);
});

it("keeps both purchase notifications when separate trades earn them", async () =>
{
    const { sam, bob } = await setup(5, 2);
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game } = await sam.query(api.board.get, { code });

    await sam.mutation(api.trading.play, { code, expectedTurn: 0, expectedPeriod: 0, stockKey: 8, quantity: 1000 });
    await bob.mutation(api.trading.play, { code, expectedTurn: 1, expectedPeriod: 0 });
    await sam.mutation(api.trading.play, { code, expectedTurn: 2, expectedPeriod: 0, stockKey: 8, quantity: 10_000 });

    const awards = await sam.query(api.profile.notifications, { gameId: game._id });

    expect(awards.map(({ achievement }) => achievement)).toEqual(["first-buy", "large-buy"]);
});

it("records the engine-verified maximum and concentration for an all-in trade", async () =>
{
    const { t, sam } = await setup();
    const code = "test";

    await sam.mutation(api.games.start, { code });
    await sam.mutation(api.trading.play, { code, expectedTurn: 0, expectedPeriod: 0, stockKey: 8, quantity: 24_000 });
    const { game, player } = await sam.query(api.board.get, { code });
    const trade = await t.run(async (context) => await context.db.query("gameActions")
        .withIndex("by_actor", (q) => q.eq("actorPlayerId", player._id)).first());
    const awards = await sam.query(api.profile.notifications, { gameId: game._id });

    expect(trade?.achievement).toMatchObject({ maxed: true, allInStock: 8 });
    expect(awards.map(({ achievement }) => achievement)).toContain("all-in-stock");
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

    const announced = awards.map(({ achievement }) => achievement);

    expect(announced).toEqual(expect.arrayContaining(["one-pass-period", "cash-period"]));
    expect(announced).not.toContain("cash-at-close");
    expect((await sam.query(api.profile.details, {})).earned).toContain("cash-at-close");
});

it("stores every unlock but queues only the highest new reward in each category", async () =>
{
    const { t, sam } = await setup();
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game, player } = await sam.query(api.board.get, { code });

    await t.run(async (context) =>
    {
        await context.db.patch(player._id, { cash: 10_000_000 });
        await context.db.patch(game._id, { status: "closed", currentPeriod: game.periodCount });
    });
    await sam.mutation(api.rounds.next, { code, expectedPeriod: game.periodCount });
    const awards = await sam.query(api.profile.notifications, { gameId: game._id });
    const announced = awards.map(({ achievement }) => achievement);
    const { earned } = await sam.query(api.profile.details, {});

    expect(announced).toEqual(expect.arrayContaining(["classic-ten-million", "triple"]));
    expect(announced).not.toContain("classic-million");
    expect(announced).not.toContain("classic-five-million");
    expect(announced).not.toContain("double");
    expect(earned).toEqual(expect.arrayContaining(["classic-million", "classic-five-million", "classic-ten-million", "double", "triple"]));

    const cached = await t.run(async (context) => await context.db.query("playerGameProfiles")
        .withIndex("by_player", (q) => q.eq("playerId", player._id)).unique());
    const { page: [history] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

    expect(cached).toMatchObject({ finalWorth: 10_000_000, rank: 1 });
    expect(history.performance?.earned).toEqual(cached?.earned);

    // A profile snapshot saved before this badge existed still has the final net worth.
    await t.run(async (context) =>
    {
        await context.db.patch(cached!._id, { earned: cached!.earned.filter((id) => id !== "classic-ten-million") });
    });
    const { page: [olderHistory] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

    expect(olderHistory.performance?.earned).toContain("classic-ten-million");
});

for (const { cash, rank, beatAda } of [
    { cash: 90_000, rank: 1, beatAda: true },
    { cash: 80_000, rank: 1, beatAda: true },
    { cash: 70_000, rank: 2, beatAda: false },
])
{
    it(`awards Beat Ada according to the final ranking with £${cash}`, async () =>
    {
        const { t, sam, bob } = await setup(5, 2);
        const code = "test";

        await sam.mutation(api.npc.lobby.add, { code, personality: "ada" });
        await sam.mutation(api.games.start, { code });
        const { game, player } = await sam.query(api.board.get, { code });
        const { player: otherHuman } = await bob.query(api.board.get, { code });

        await t.run(async (context) =>
        {
            await context.db.patch(player._id, { cash });
            await context.db.patch(otherHuman._id, { cash: 80_000 });
            await context.db.patch(game._id, { status: "closed", currentPeriod: game.periodCount });
        });

        expect((await sam.query(api.profile.details, {})).earned).not.toContain("beat-ada");
        await sam.mutation(api.rounds.next, { code, expectedPeriod: game.periodCount });

        const { earned } = await sam.query(api.profile.details, {});
        const { page: [history] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });
        const notifications = await sam.query(api.profile.notifications, { gameId: game._id });

        expect(history.performance?.rank).toBe(rank);
        expect(earned.includes("beat-ada")).toBe(beatAda);
        expect(history.performance?.earned.includes("beat-ada")).toBe(beatAda);
        expect(notifications.some(({ achievement }) => achievement === "beat-ada")).toBe(beatAda);
    });
}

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
            netWorth: [{ playerId: player._id, before: 3_000_000, value: 10_000_000 }] });
    });

    const { page: [history] } = await sam.query(api.profile.games, { paginationOpts: paginationOptions });

    expect(history).toMatchObject({ pack: "tech", status: "finished", performance: { finalWorth: 10_000_000, rank: 1 } });
    expect(history.performance?.earned).toContain("profit-50");
    expect(history.performance?.earned).toContain("period-fifty");
    expect(history.performance?.earned).toContain("finish");
    expect(history.performance?.earned).not.toContain("classic-ten-million");
    expect(await sam.query(api.profile.notifications, { gameId: game._id })).toEqual([]);
    expect(new Set(achievements.map(({ id }) => id)).size).toBe(87 + roster.length + achievementStocks.length);
    expect(new Set(achievements.map(({ icon }) => icon)).size).toBe(87 + roster.length + achievementStocks.length);
});

it("places achievements in the requested tiers without changing their IDs", () =>
{
    const tiers = new Map(achievementTiers.map(({ name, rewards }) => [name, rewards.map(({ id }) => id)]));

    expect([...tiers.keys()]).toEqual(["Getting started", "Beginner", "Experienced", "Expert", "Wolf of Wall Street"]);
    expect(tiers.get("Beginner")).toEqual(expect.arrayContaining([
        "one-pass-period", "sell-buy", "buy-sell", "bankrupt", "all-in-stock", "cash-at-close", "peer-pressure",
        "three-sales", "large-buy", "period-ten", "low-worth", "zero-worth", "bankruptcy-all-in", "small-positions", "always-down",
        "three-stocks", "volume", "profit-25", "win", "top-earner", "same-price-sale", "beat-frankie",
    ]));
    expect(tiers.get("Experienced")).toEqual(expect.arrayContaining([
        "all-stock-types", "rights-unowned", "rights-decline", "hold-declining", "copy-more", "classic-million",
        "million-crash", "only-max", "late-lead-lost", "five-stocks", "hundred-thousand", "period-fifty", "profit-50",
        "double", "beat-casey", "beat-ada", "beat-felix",
    ]));
    expect(tiers.get("Expert")).toEqual(expect.arrayContaining(["beat-morgan", "beat-sophie"]));
    expect(tiers.get("Wolf of Wall Street")).toEqual(expect.arrayContaining([
        "classic-ten-million", "all-lows", "all-highs", "beat-jamie",
        "beat-luke", "beat-jane", ...achievementStocks.map(({ key }) => `win-stock-${key}`),
    ]));
    expect(achievements.find(({ id }) => id === "always-down")?.name).toBe("Managed Decline");
});
