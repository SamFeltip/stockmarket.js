import { expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { setup } from "./game-setup";
import { fixture as rightsIssueFixture } from "./rights-issue-setup";

async function startGame()
{
    const { t, sam, bob } = await setup(5, 2);
    const code = "test";

    await sam.mutation(api.games.start, { code });
    const { game, players } = await sam.query(api.board.get, { code });

    await t.run(async (context) =>
    {
        for (const player of players)
        {
            await context.db.patch(player._id, { cash: 10_000_000 });
        }
    });

    const clients = [sam, bob];
    const play = (expectedTurn: number, stockKey?: number, quantity?: number) => clients[expectedTurn % 2]
        .mutation(api.trading.play, { code, expectedTurn, expectedPeriod: 0, stockKey, quantity });
    const notifications = async (client = sam) => (await client.query(api.profile.notifications, { gameId: game._id }))
        .map(({ achievement }) => achievement);
    const gameAwards = async (client = sam) => (await client.query(api.profile.games, {
        paginationOpts: { cursor: null, numItems: 1 },
    })).page[0].performance?.earned;

    return { play, notifications, gameAwards, bob };
}

it("requires the two chairmanships to overlap", async () =>
{
    const { play, notifications, gameAwards } = await startGame();

    await play(0, 8, 100_000);
    expect(await notifications()).toContain("chairman");
    await play(1);
    await play(2, 8, -100_000);
    await play(3);
    await play(4, 9, 100_000);

    expect(await notifications()).not.toContain("two-chairs");
    expect(await gameAwards()).not.toContain("two-chairs");
});

it("awards overlapping chairmanships and remembers them after a sale", async () =>
{
    const { play, notifications, gameAwards } = await startGame();

    await play(0, 8, 100_000);
    await play(1);
    await play(2, 9, 100_000);
    expect(await notifications()).toContain("two-chairs");

    await play(3);
    await play(4, 8, -100_000);
    expect(await gameAwards()).toContain("two-chairs");
});

it("counts the chairmanship inherited when an opponent sells", async () =>
{
    const { play, notifications, gameAwards, bob } = await startGame();

    await play(0, 8, 100_000);
    await play(1, 8, 100_000);
    await play(2);
    await play(3, 9, 100_000);
    expect(await notifications(bob)).not.toContain("two-chairs");
    expect(await gameAwards(bob)).not.toContain("two-chairs");

    await play(4, 8, -100_000);
    expect(await notifications(bob)).toContain("two-chairs");

    await play(5, 9, -100_000);
    expect(await gameAwards(bob)).toContain("two-chairs");
});

it("counts a second chairmanship gained through a Rights Issue", async () =>
{
    const { t, bob, board, command, insightId } = await rightsIssueFixture();

    await t.run(async (context) => await context.db.patch(board.player._id, {
        holdings: [{ stockKey: 8, quantity: 90_000 }, { stockKey: 9, quantity: 100_000 }],
    }));

    await bob.mutation(api.rightsIssue.activate, command);
    await bob.mutation(api.rightsIssue.decide, { code: "test", insightId, expectedIndex: 0, quantity: 10_000 });

    const awards = await bob.query(api.profile.notifications, { gameId: board.game._id });

    expect(awards.map(({ achievement }) => achievement)).toContain("two-chairs");
});
