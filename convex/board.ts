import { debentureClaims } from "./game/debenture";
import { query } from "./_generated/server";
import { v } from "convex/values";
import { boardHistory, member, members, netWorth, portfolioChartHistory, revealProgress, rolesByPlayer, roundInsights } from "./library";

import { phoneHost, spectatorHost } from "./game/hosting";
import { publicIdentity } from "./npc/identity";
import { displayGameStocks, revealInsights, type SettlementCard } from "../../stockmarket-shared/src/engine/packRules";
import { readEngine } from "./engine";
import { playerPeriodInsights, privateForecasts, retainedDebentures } from "../../stockmarket-shared/src/engine/dealing";
import { publicTradingDates } from "./packSettings";
import { legacyTechRounds } from "../shared/packs";
import { techForecastDescription } from "../../stockmarket-shared/src/engine/techMarket";

export const get = query({
    args: { code: v.string(), separateSubscriptions: v.optional(v.boolean()) },
    handler: async (context, { code, separateSubscriptions }) =>
    {
        const { game, player, user, seats: preparedSeats } = await member(context, code);
        const [seats, stocks] = await Promise.all([
            preparedSeats ?? members(context, game._id),
            displayGameStocks(readEngine(context), game),
        ]);
        const roles = rolesByPlayer(seats, stocks);
        const reveal = game.status === "closed" || game.status === "special_insights" || game.status === "finished";
        const allInsights = reveal ? await roundInsights(context, game)
            : await playerPeriodInsights(readEngine(context), player._id, game.currentPeriod);
        const retained = await retainedDebentures(readEngine(context), game, player._id);
        const claims = await debentureClaims(context, game, player, allInsights.concat(retained));
        const players = await Promise.all(seats.map(async (seat) =>
        {
            const display = await publicIdentity(context, seat);

            return { _id: seat._id, _creationTime: seat._creationTime, gameId: seat.gameId,
                userId: seat.userId, controller: seat.controller ?? { kind: "human" as const, userId: seat.userId! },
                roles: roles.get(seat._id) ?? [],
                cash: seat.cash, holdings: seat.holdings, active: seat.active, ...display,
                netWorth: netWorth(seat, game) };
        }));
        const ranking = [...players].toSorted((a, b) => b.netWorth - a.netWorth);
        const [feed, { trades, portfolioHistory, portfolioEvents, historyIncludesTrades }] = await Promise.all([
            context.db.query("feed").withIndex("by_game", (q) => q.eq("gameId", game._id)).order("desc").take(100),
            boardHistory(context, game, seats.length, separateSubscriptions),
        ]);

        const legacyRounds = legacyTechRounds(game);
        const insights: SettlementCard[] = reveal
            ? revealInsights(game, allInsights, seats, stocks).concat(retained)
            : allInsights.filter((insight) => insight.playerId === player._id && (!legacyRounds || !insight.forecast))
                .concat(retained, legacyRounds ? await privateForecasts(readEngine(context), game, player._id) : [])
                .map((card) => card.forecast
                    ? { ...card, description: techForecastDescription(game.techStart, card) } : card);

        return {
            game: { _id: game._id, _creationTime: game._creationTime, code: game.code,
                pack: game.pack, tradingDates: publicTradingDates(game), hostId: phoneHost(game, seats),
                currentPlayerId: game.currentPlayerId ?? seats.find((seat) => seat.userId === game.currentUserId)?._id,
                currentUserId: game.currentUserId, currentPeriod: game.currentPeriod, periodCount: game.periodCount,
                tvControlled: Boolean(game.tvTokenHash), spectatorControlled: Boolean(spectatorHost(game, seats)),
                prices: game.prices, priceHistory: game.priceHistory, status: game.status, turn: game.turn,
                suspended: game.suspended, suspensionPeriod: game.suspensionPeriod,
                tradeHistoryStart: game.tradeHistoryStart,
                revealProgress: reveal && !separateSubscriptions
                    ? await revealProgress(context, game) : game.revealProgress,
                targetedSuspensions: game.targetedSuspensions, tradingSuspensions: game.tradingSuspensions,
                rightsIssue: game.rightsIssue },
            debentureOffers: claims,
            player, user: { _id: user._id, name: user.name, profileRoot: user.profileRoot }, stocks, feed,
            trades, portfolioHistory, portfolioEvents, historyIncludesTrades,
            players: players.map((seat) => ({
                ...seat, ranking: ranking.findIndex((item) => item._id === seat._id) + 1,
            })),
            // Opponents' private insights never cross the wire while trading is open.
            insights,
        };
    },
});

export const livePortfolioHistory = query({
    args: { code: v.string() },
    handler: async (context, { code }) =>
    {
        const { game, seats } = await member(context, code);

        return game.status === "playing" ? portfolioChartHistory(context, game, seats?.length) : null;
    },
});
