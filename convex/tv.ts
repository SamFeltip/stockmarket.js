import { generateTvCode } from "../shared/tv-code";
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { boardHistory, currentHistoryRange, fail, gameByCode, members, netWorth, normalizeCode, revealProgress, rolesByPlayer, roundInsights, tradeHistory } from "./library";
import { publicIdentity } from "./npc/identity";
import { spectatorHost } from "./game/hosting";
import { launchGame } from "./launch";
import { advancePeriod } from "./advancePeriod";

import { displayGameStocks, revealInsights, validPackLength } from "../../stockmarket-shared/src/engine/packRules";
import { readEngine } from "./engine";
import { changeLobbyPack, openingMarket, publicTradingDates, setLobbyLength } from "./packSettings";
import { packValidator } from "./schema";

async function tokenHash(token: string)
{
    if (!/^[a-f0-9]{64}$/.test(token))
    {
        fail("Invalid TV control token");
    }

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));

    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// A device is never a player. Its capability authorizes TV host actions.
export const create = mutation({
    args: { code: v.optional(v.string()), periodCount: v.number(), token: v.string(), pack: v.optional(packValidator) },
    handler: async (context, arguments_) =>
    {
        const hash = await tokenHash(arguments_.token);
        if (!validPackLength(arguments_.pack, arguments_.periodCount))
        {
            fail("Invalid game length");
        }

        const findCode = (code: string) => context.db.query("games").withIndex("by_code", (q) => q.eq("code", code)).unique();
        let code: string;
        if (arguments_.code === undefined)
        {
            const existing = await context.db.query("games").withIndex("by_tv_token", (q) => q.eq("tvTokenHash", hash)).first();
            if (existing)
            {
                return existing.code;
            }

            code = await generateTvCode(async (candidate) => Boolean(await findCode(candidate)));
        }
        else
        {
            code = normalizeCode(arguments_.code);
            const existing = await findCode(code);
            if (existing)
            {
                if (existing.tvTokenHash === hash)
                {
                    return code;
                }

                fail("Lobby code already exists; choose another code");
            }
        }

        const market = await openingMarket(context, arguments_.pack, arguments_.periodCount);

        await context.db.insert("games", {
            code, tvTokenHash: hash, ...market, currentPeriod: 0,
            turn: 0, status: "waiting", suspended: [],
            tradeHistoryStart: 0, rulesVersion: 2, rosterRevision: 0,
        });

        return code;
    },
});

export const setPack = mutation({
    args: { code: v.string(), token: v.string(), pack: packValidator },
    handler: async (context, { code, token, pack }) =>
    {
        const game = await gameByCode(context, code);
        if (game.status !== "waiting" || !game.tvTokenHash || await tokenHash(token) !== game.tvTokenHash)
        {
            fail("Only the controlling TV can change the stock pack");
        }

        await changeLobbyPack(context, game, await members(context, game._id), pack);
    },
});

export const setLength = mutation({
    args: { code: v.string(), token: v.string(), periodCount: v.number() },
    handler: async (context, { code, token, periodCount }) =>
    {
        const game = await gameByCode(context, code);
        if (game.status !== "waiting" || !game.tvTokenHash || await tokenHash(token) !== game.tvTokenHash)
        {
            fail("Only the controlling TV can change game length");
        }

        await setLobbyLength(context, game, periodCount);
    },
});

export const start = mutation({
    args: { code: v.string(), token: v.string() },
    handler: async (context, { code, token }) =>
    {
        const game = await gameByCode(context, code);
        if (!game.tvTokenHash || await tokenHash(token) !== game.tvTokenHash)
        {
            fail("Only the TV that created this lobby can launch it");
        }

        await launchGame(context, game);
    },
});

export const next = mutation({
    args: { code: v.string(), token: v.string(), expectedPeriod: v.number() },
    handler: async (context, { code, token, expectedPeriod }) =>
    {
        const game = await gameByCode(context, code);
        if (!game.tvTokenHash || await tokenHash(token) !== game.tvTokenHash)
        {
            fail("Only the controlling TV can advance the round");
        }

        await advancePeriod(context, game, expectedPeriod);
    },
});

// Trade markers are public on the spectator board during trading.
export const trades = query({
    args: { gameId: v.id("games"), seatCount: v.number(), start: v.optional(v.number()),
        range: v.optional(v.object({ from: v.number(), before: v.number() })) },
    handler: async (context, { gameId, range }) =>
    {
        // Older clients still send seatCount and start. The query uses only stored game data.
        if (range)
        {
            const { from, before } = range;
            if (!Number.isSafeInteger(from) || !Number.isSafeInteger(before) || from < 0 || before <= from
              || before - from > 4)
            {
                fail("Trade history must cover one to four periods");
            }

            return tradeHistory(context, gameId, range);
        }

        const game = await context.db.get(gameId);

        return game ? tradeHistory(context, gameId, currentHistoryRange(game)) : [];
    },
});

// Explicit allowlist: insight cards become public only after trading closes.
// Never return a raw game, account, capability, or an open-period insight.
export const board = query({
    args: { code: v.string(), separateSubscriptions: v.optional(v.boolean()) },
    handler: async (context, { code, separateSubscriptions }) =>
    {
        const normalized = normalizeCode(code);
        const game = await context.db.query("games").withIndex("by_code", (q) => q.eq("code", normalized)).unique();
        if (!game)
        {
            return null;
        }

        const [seats, catalog] = await Promise.all([
            members(context, game._id),
            displayGameStocks(readEngine(context), game),
        ]);
        const stocks = catalog.filter((stock) => stock.display);
        const canReveal = game.status === "closed" || game.status === "special_insights";
        const roles = rolesByPlayer(seats, stocks);
        const [revealed, { latestPurchase, ...history }, feed] = await Promise.all([
            canReveal ? roundInsights(context, game) : [],
            boardHistory(context, game, seats.length, separateSubscriptions),
            context.db.query("feed").withIndex("by_game", (q) => q.eq("gameId", game._id)).order("desc").take(24),
        ]);
        const reveal = canReveal ? {
            period: game.currentPeriod, trades: history.trades,
            prices: game.prices.map((price) => ({ stockKey: price.stockKey, value: price.value })),
            suspended: game.suspended,
            revealProgress: separateSubscriptions ? game.revealProgress : await revealProgress(context, game),
            suspensionPeriod: game.suspensionPeriod,
            targetedSuspensions: game.targetedSuspensions,
            stocks: catalog.map((stock) => ({ key: stock.key, name: stock.name, display: stock.display,
                imagePath: stock.imagePath,
                secondaryImagePath: stock.secondaryImagePath, variation: stock.variation })),
            insights: revealInsights(game, revealed, seats, catalog).map((insight) => ({
                _id: insight._id, playerId: insight.playerId,
                stockKey: insight.stockKey, value: insight.value, description: insight.description,
                resolved: insight.resolved, chanceKind: insight.chanceKind, used: insight.used,
                period: insight.period, bonusRole: insight.bonusRole,
                removedInsightId: insight.removedInsightId, forecast: insight.forecast,
                marketSteps: insight.marketSteps })),
        } : null;
        const players = await Promise.all(seats.map(async (seat) =>
        {
            const display = await publicIdentity(context, seat);

            return {
                id: seat._id, name: display.name, profileRoot: display.profileRoot, kind: display.kind,
                tagline: display.tagline, npcPersonality: display.npcPersonality,
                roles: roles.get(seat._id) ?? [],
                cash: seat.cash, holdings: seat.holdings.filter((holding) =>
                    stocks.some((stock) => stock.key === holding.stockKey)), netWorth: netWorth(seat, game),
            };
        }));
        // Older TVs use the latest purchase from the history they already request.
        const purchase = latestPurchase ?? feed.find((item) => (item.quantity ?? 0) > 0);
        const viewerId = await getAuthUserId(context);
        const displayHost = spectatorHost(game, seats);

        return {
            canControl: Boolean(viewerId && viewerId === (displayHost ?? game.hostId) && !game.tvTokenHash),
            reveal, ...history,
            latestPurchase: purchase ? { title: purchase.title, message: purchase.message } : null,
            game: { id: game._id, tradeHistoryStart: game.tradeHistoryStart, code: game.code, pack: game.pack,
                tradingDates: publicTradingDates(game),
                status: game.status, currentPeriod: game.currentPeriod,
                tvControlled: Boolean(game.tvTokenHash), spectatorControlled: Boolean(displayHost),
                tradingSuspensions: game.tradingSuspensions,
                periodCount: game.periodCount, turn: game.turn, rightsIssue: game.rightsIssue,
                currentPlayerId: game.currentPlayerId
                  ?? seats.find((seat) => seat.userId === game.currentUserId)?._id },
            stocks: stocks.map((stock) => ({ key: stock.key, name: stock.name, imagePath: stock.imagePath,
                secondaryImagePath: stock.secondaryImagePath, startingValue: stock.startingValue,
                value: game.prices.find((price) => price.stockKey === stock.key)?.value ?? stock.startingValue,
                held: players.reduce((sum, player) => sum + (player.holdings.find((holding) =>
                    holding.stockKey === stock.key)?.quantity ?? 0), 0) })),
            history: (game.priceHistory ?? []).map((entry) => ({ period: entry.period,
                prices: entry.prices.filter((price) => stocks.some((stock) => stock.key === price.stockKey)),
                ...(entry.steps && {
                    steps: entry.steps.filter((step) => stocks.some((stock) => stock.key === step.stockKey)),
                }) })),
            players,
            feed: feed.map((item) => ({ id: item._id, at: item._creationTime, period: item.period,
                title: item.title, message: item.message, imageRoot: item.imageRoot, colour: item.colour,
                stockKey: item.stockKey, quantity: item.quantity, cashBonus: item.cashBonus,
                debenturePayout: item.debenturePayout, redemptionName: item.redemptionName,
                roleBefore: item.roleBefore, roleAfter: item.roleAfter })),
        };
    },
});
