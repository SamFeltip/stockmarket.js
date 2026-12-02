import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { api } from "../convex/_generated/api";
import { FeedMessage } from "../src/FeedMessage";
import { tradeLabel } from "../src/TradeMarkers";
import { PlayAnimation } from "../src/PlayAnimation";
import { DebentureModal, DebentureStockChoice } from "../src/DebentureModal";
import { PlayerDock } from "../src/PlayerDock";
import { bankruptGame } from "./debenture-setup";

const client = new ConvexReactClient("https://debenture-test.invalid");

it("retains unused debentures privately across deals and removes their physical copies from the fresh deck", async () =>
{
    const { t, sam, bob, board, insightId, physicalCard } = await bankruptGame();
    const retained = board.insights.find((card) => card._id === insightId)!;

    expect(retained.period).toBe(0);
    expect(board.game.currentPeriod).toBe(1);
    const fresh = await t.run(async (context) => await context.db.query("playerInsights")
        .withIndex("by_game_period", (q) => q.eq("gameId", board.game._id).eq("period", 1)).collect());

    expect(fresh).toHaveLength(40);
    expect(fresh.some((card) => card.catalogCardId === physicalCard.id)).toBe(false);
    const opponent = await bob.query(api.board.get, { code: "test" });

    expect(opponent.insights.some((card) => card._id === insightId)).toBe(false);
    const html = renderToStaticMarkup(
        <ConvexProvider client={client}><PlayerDock board={{ ...board, insights: [retained] }} /></ConvexProvider>,
    );

    expect(html).toContain(`data-bs-target="#chance-card-${insightId}"`);
    expect(html).toContain("Choose one bankrupt company and sell all your stocks at the opening price");
    expect(html).not.toContain("dock-card-expiry");
    expect(html).not.toContain("stays until next period");
    expect(html).toContain(">Single use.</p>");
    expect(html).toContain("20,000 stocks");
    expect(html).toContain("£2.50 each");
    expect(html).toContain("role=\"radiogroup\"");
    expect(html).toContain("type=\"radio\"");
    expect(html).toContain("Cancel");
    expect(html).toContain("Sell");
    expect((await sam.query(api.board.get, { code: "test" })).debentureOffers.bankruptcy)
        .toContainEqual({ stockKey: 8, quantity: 20_000, amount: 50_000, unitPrice: 2.5,
            claimUntilPeriod: 2, unavailableReason: null });
});

it("labels a fresh Debenture only when another period follows", async () =>
{
    const { board, insightId } = await bankruptGame();
    const card = board.insights.find((insight) => insight._id === insightId)!;
    const freshBoard = { ...board, insights: [{ ...card, period: board.game.currentPeriod }] };
    const html = renderToStaticMarkup(
        <ConvexProvider client={client}><PlayerDock board={freshBoard} /></ConvexProvider>,
    );

    expect(html).toContain("class=\"dock-card-expiry\">stays until next period");
    expect(html).toContain("This card stays until next period. Single use.");

    const finalBoard = { ...freshBoard, game: { ...freshBoard.game, periodCount: freshBoard.game.currentPeriod } };
    const finalHtml = renderToStaticMarkup(
        <ConvexProvider client={client}><PlayerDock board={finalBoard} /></ConvexProvider>,
    );

    expect(finalHtml).toContain(`data-bs-target="#chance-card-${insightId}"`);
    expect(finalHtml).not.toContain("dock-card-expiry");
    expect(finalHtml).not.toContain("stays until next period");
});

it("sells only the chosen bankrupt holding at the game opening price, consumes the card and one turn, and broadcasts the payout", async () =>
{
    const { t, sam, board, insightId, command } = await bankruptGame();

    await expect(sam.mutation(api.trading.play, {
        code: "test", expectedPeriod: command.expectedPeriod, expectedTurn: command.expectedTurn, stockKey: 8, quantity: -1000,
    })).rejects.toThrow("This stock cannot be traded");
    await sam.mutation(api.trading.redeemDebenture, command);
    const after = await sam.query(api.board.get, { code: "test" });
    const publicBoard = (await sam.query(api.tv.board, { code: "test" }))!;

    expect(after.player.cash).toBe(board.player.cash + 50_000);
    expect(after.player.holdings.find((holding) => holding.stockKey === 8)?.quantity).toBe(0);
    expect(after.player.holdings.filter((holding) => holding.stockKey !== 8))
        .toEqual(board.player.holdings.filter((holding) => holding.stockKey !== 8));
    expect(after.game.turn).toBe(1);
    expect(after.game.currentPlayerId).toBe(after.players[1]._id);
    expect((await t.run(async (context) => await context.db.get(insightId)))?.used).toBe(true);
    expect(after.feed[0]).toMatchObject({ stockKey: 8, quantity: -20_000, debenturePayout: 50_000,
        portfolio: { chanceKind: "debenture", turn: 0, before: board.players[0].netWorth, after: after.players[0].netWorth } });
    expect(publicBoard.feed[0].debenturePayout).toBe(50_000);
    const history = { gameId: board.game._id, seatCount: board.players.length };
    const markers = await t.query(api.tv.trades, { ...history, start: 0 });

    expect(markers).toEqual(await t.query(api.tv.trades, history));
    expect(markers.at(-1)).toMatchObject({ period: 1, bargainRound: 1, quantity: -20_000, debenturePayout: 50_000 });
    const feed = renderToStaticMarkup(<FeedMessage item={after.feed[0]} stocks={after.stocks} />);

    expect(feed).toContain("Debenture sold at £50,000");
    await t.run((context) => context.db.patch(board.game._id, { status: "closed" }));
    const reveal = (await sam.query(api.tv.board, { code: "test" }))!.reveal!;

    expect(tradeLabel(reveal.trades.find((trade) => trade.debenturePayout === 50_000)!))
        .toContain("redeemed 20,000 shares with a Debenture for £50,000");
    const popup = renderToStaticMarkup(<PlayAnimation board={{ ...after, feed: [after.feed[0]] }} preview />);

    expect(popup).toContain("Debenture sold at £50,000");
    expect(popup).toContain("-20,000");
    expect(popup).toContain(board.stocks.find((stock) => stock.key === 8)!.imagePath);
    await t.run(async (context) => await context.db.patch(board.game._id,
        { status: "playing", turn: 4, currentPlayerId: board.player._id, currentUserId: board.user._id }));
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedTurn: 4 }))
        .rejects.toThrow("cannot be used");
    expect((await sam.query(api.board.get, { code: "test" })).player.cash).toBe(after.player.cash);
});

it("expires old cards and allows a fresh card to claim in the second bankruptcy round", async () =>
{
    const { t, sam, board, command, insightId } = await bankruptGame();

    await t.run(async (context) => await context.db.patch(board.game._id, { currentPeriod: 2 }));
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 2 }))
        .rejects.toThrow("cannot be used");
    const expired = await sam.query(api.board.get, { code: "test" });

    expect(expired.insights.some((card) => card._id === insightId)).toBe(false);
    await t.run(async (context) =>
    {
        await context.db.patch(insightId, { period: 1 });
        await context.db.patch(board.game._id, { currentPeriod: 3 });
    });
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 3 }))
        .rejects.toThrow("cannot be used");
    await t.run(async (context) =>
    {
        await context.db.patch(insightId, { period: 2 });
        await context.db.patch(board.game._id, { currentPeriod: 3 });
    });
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 3 }))
        .rejects.toThrow("claim window has ended");
    await t.run(async (context) => await context.db.patch(board.game._id, { currentPeriod: 2,
        prices: board.game.prices.map((price) => price.stockKey === 8 ? { ...price, value: 1 } : price) }));
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 2 }))
        .rejects.toThrow("bankrupt stock");
    await t.run(async (context) =>
    {
        await context.db.patch(board.game._id, { prices: board.game.prices });

        for (const action of await context.db.query("gameActions").collect())
        {
            await context.db.delete(action._id);
        }
    });
    const offer = (await sam.query(api.board.get, { code: "test" })).debentureOffers.bankruptcy![0];

    expect(offer).toMatchObject({ unitPrice: 2.5, amount: 50_000, unavailableReason: null });
    await sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 2 });
    expect((await sam.query(api.board.get, { code: "test" })).player.cash).toBe(board.player.cash + 50_000);
});

it("rejects foreign cards, stale commands, wrong powers, future cards and claims outside your turn", async () =>
{
    const { t, sam, bob, outsider, board, insightId, command } = await bankruptGame();

    await expect(outsider.mutation(api.trading.redeemDebenture, command)).rejects.toThrow();
    await expect(bob.mutation(api.trading.redeemDebenture, command)).rejects.toThrow("not your turn");
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedTurn: 1 })).rejects.toThrow("turn has changed");
    await expect(sam.mutation(api.trading.redeemDebenture, { ...command, expectedPeriod: 0 })).rejects.toThrow("turn has changed");
    await t.run(async (context) => await context.db.patch(insightId, { chanceKind: "loan" }));
    await expect(sam.mutation(api.trading.redeemDebenture, command)).rejects.toThrow("cannot be used");
    await t.run(async (context) => await context.db.patch(insightId, { chanceKind: "debenture", period: 2 }));
    await expect(sam.mutation(api.trading.redeemDebenture, command)).rejects.toThrow("cannot be used");
    await t.run(async (context) => await context.db.patch(insightId, { period: 0, playerId: board.players[1]._id }));
    await expect(sam.mutation(api.trading.redeemDebenture, command)).rejects.toThrow("cannot be used");
    expect((await sam.query(api.board.get, { code: "test" })).player.cash).toBe(board.player.cash);
});

it("keeps the empty-state dialog useful and closes trading when a claim uses the last turn", async () =>
{
    const { t, sam, board, insightId, command } = await bankruptGame();
    const html = renderToStaticMarkup(
        <ConvexProvider client={client}>
            <DebentureModal
                board={{ ...board, debentureOffers: {}, game: { ...board.game, currentPeriod: 0 } }}
                insightId={insightId}
                used={false}
            />
        </ConvexProvider>,
    );

    expect(html).toMatch(/class="debenture-stock-list"[^>]*><div class="debenture-empty">no bankrupt stocks to sell<\/div><\/div>/);
    expect(html).not.toContain("type=\"radio\"");
    expect(html).not.toContain("Choose a stock to see its payout");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Sell<\/button>/);
    expect(html).toContain("This card stays until next period. Single use.");
    const turn = board.players.length * 3 - 1;

    await t.run(async (context) => await context.db.patch(board.game._id, { turn }));
    await sam.mutation(api.trading.redeemDebenture, { ...command, expectedTurn: turn });
    expect((await sam.query(api.board.get, { code: "test" })).game.status).toBe("closed");
});

it("places the selected check outside the logo and shows it on only the chosen stock box", async () =>
{
    const { board } = await bankruptGame();
    const offer = { ...board.debentureOffers.bankruptcy![0], stock: board.stocks.find((stock) => stock.key === 8)! };
    for (const selectedIndex of [0, 1])
    {
        const html = renderToStaticMarkup(
            <>
                {[0, 1].map((index) => (
                    <DebentureStockChoice
                        key={index}
                        offer={offer}
                        selected={index === selectedIndex}
                        busy={false}
                        name="debenture-test"
                        onSelect={() => undefined}
                    />
                ))}
            </>,
        );

        expect(html.match(/class="debenture-stock-check"/g)).toHaveLength(1);
        expect(html.match(/checked=""/g)).toHaveLength(1);
        expect(html.match(/debenture-stock is-selected/g)).toHaveLength(1);
        // The check is a sibling of the picture, so its positioned parent is the whole stock box.
        expect(html).toMatch(/class="debenture-stock-picture"><img[^>]*\/><\/span><span class="debenture-stock-check"/);
        expect(html).toContain("aria-label=\"UB: 20,000 stocks\"");
        expect(html).toContain("£2.50 each");
    }
});

it("keeps unavailable and busy stock choices disabled without hiding their details", async () =>
{
    const { board } = await bankruptGame();
    const offer = { ...board.debentureOffers.bankruptcy![0], stock: board.stocks.find((stock) => stock.key === 8)! };
    for (const [busy, unavailableReason] of [[true, null], [false, "The claim window has ended."]] as const)
    {
        const html = renderToStaticMarkup(
            <DebentureStockChoice
                offer={{ ...offer, unavailableReason }}
                selected={false}
                busy={busy}
                name="debenture-test"
                onSelect={() => undefined}
            />,
        );

        expect(html).toMatch(/<input[^>]*disabled=""/);
        expect(html).not.toContain("debenture-stock-check");
        expect(html).toContain("20,000 stocks");

        if (unavailableReason)
        {
            expect(html).toContain(unavailableReason);
        }
    }
});
