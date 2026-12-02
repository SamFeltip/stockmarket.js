import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { packIds } from "../shared/packs";
import { roster } from "../../stockmarket-shared/src/npc-catalog";

export const stockFields = {
    key: v.number(), name: v.string(), startingValue: v.number(), imagePath: v.string(),
    secondaryImagePath: v.string(), variation: v.number(), display: v.boolean(),
};

export const insightFields = {
    key: v.number(), stockKey: v.number(), description: v.string(), value: v.number(),
};

export const companyRoleValidator = v.union(v.literal("chairman"), v.literal("director"));

export const personalityValidator = v.union(...roster.map((entry) => v.literal(entry.id)));

export const actionValidator = v.union(v.object({ kind: v.literal("pass") }), v.object({
    kind: v.union(v.literal("buy"), v.literal("sell")), stockKey: v.number(), quantity: v.number(),
}));

export const packValidator = v.union(...packIds.map((id) => v.literal(id)));

const forecast = v.optional(v.object({ from: v.number(), to: v.number() }));

export const chanceKindValidator = v.union(v.literal("rights"), v.literal("hold"), v.literal("loan"), v.literal("print-money"), v.literal("debenture"), v.literal("bankruptcy-buyout"), v.literal("option"));

const debentureRule = v.optional(v.union(v.literal("bankruptcy"), v.literal("price-drop"), v.literal("fixed-bankruptcy")));

const pricesValidator = v.array(v.object({ stockKey: v.number(), value: v.number() }));

export default defineSchema({
    ...authTables,
    users: defineTable({
        name: v.string(), email: v.optional(v.string()), profileRoot: v.string(),
        emailVerificationTime: v.optional(v.number()), isAnonymous: v.optional(v.boolean()),
    }).index("email", ["email"]),
    playerAchievements: defineTable({
        userId: v.id("users"), gameId: v.id("games"), achievement: v.string(), seen: v.boolean(),
    }).index("by_user", ["userId"]).index("by_user_game_seen", ["userId", "gameId", "seen"])
        .index("by_user_achievement", ["userId", "achievement"]),
    playerGameProfiles: defineTable({
        playerId: v.id("players"), achievementVersion: v.optional(v.number()), finalWorth: v.number(), rank: v.union(v.number(), v.null()), trades: v.number(),
        stocks: v.array(v.object({ key: v.number(), purchases: v.number() })), earned: v.array(v.string()),
    }).index("by_player", ["playerId"]),
    stocks: defineTable(stockFields).index("by_key", ["key"]),
    insights: defineTable(insightFields).index("by_key", ["key"]),
    games: defineTable({
        tvTokenHash: v.optional(v.string()),
        spectatorHostId: v.optional(v.id("users")),
        code: v.string(), hostId: v.optional(v.id("users")), currentUserId: v.optional(v.id("users")),
        currentPlayerId: v.optional(v.id("players")),
        rulesVersion: v.optional(v.number()), rosterRevision: v.optional(v.number()),
        catalogVersion: v.optional(v.string()), tradeHistoryStart: v.optional(v.number()),
        periodCount: v.number(), currentPeriod: v.number(), turn: v.number(),
        pack: v.optional(packValidator), techStart: v.optional(v.number()), standardPeriodCount: v.optional(v.number()),
        techPeriodCount: v.optional(v.number()),
        status: v.union(v.literal("waiting"), v.literal("playing"), v.literal("closed"),
            v.literal("special_insights"), v.literal("finished")),
        prices: v.array(v.object({ stockKey: v.number(), value: v.number() })),
        priceHistory: v.optional(v.array(v.object({
            period: v.number(), prices: v.array(v.object({ stockKey: v.number(), value: v.number() })),
            steps: v.optional(v.array(v.object({
                stockKey: v.number(), values: v.array(v.number()), count: v.number(),
            }))),
        }))),
        suspended: v.array(v.number()),
        revealProgress: v.optional(v.object({ step: v.number(), summary: v.boolean() })),
        suspensionPeriod: v.optional(v.number()),
        targetedSuspensions: v.optional(v.array(v.object({ stockKey: v.number(), playerIds: v.array(v.id("players")) }))),
        tradingSuspensions: v.optional(v.array(v.object({ stockKey: v.number(), value: v.number(),
            excludedPlayerIds: v.array(v.id("players")) }))),
        rightsIssue: v.optional(v.object({
            insightId: v.id("playerInsights"), stockKey: v.number(), actorPlayerId: v.id("players"),
            period: v.number(), turn: v.number(), index: v.number(), completed: v.optional(v.boolean()),
            offers: v.array(v.object({ playerId: v.id("players"), held: v.number(), maximum: v.number(),
                purchased: v.optional(v.number()) })),
        })),
    }).index("by_code", ["code"]).index("by_tv_token", ["tvTokenHash"]),
    revealCursors: defineTable({
        gameId: v.id("games"), period: v.number(), step: v.number(), summary: v.boolean(),
    }).index("by_game", ["gameId"]),
    players: defineTable({
        gameId: v.id("games"), userId: v.optional(v.id("users")),
        controller: v.optional(v.union(v.object({ kind: v.literal("human"), userId: v.id("users") }),
            v.object({ kind: v.literal("npc"), personality: personalityValidator }))),
        seatOrder: v.optional(v.number()), periodStartRanking: v.optional(v.number()), cash: v.number(),
        active: v.boolean(),
        directorSince: v.optional(v.array(v.object({ stockKey: v.number(), order: v.number() }))),
        chairmanSince: v.optional(v.array(v.object({ stockKey: v.number(), order: v.number() }))),
        holdings: v.array(v.object({ stockKey: v.number(), quantity: v.number() })),
    }).index("by_game", ["gameId"]).index("by_user", ["userId"])
        .index("by_game_user", ["gameId", "userId"]),
    playerInsights: defineTable({
        gameId: v.id("games"), playerId: v.id("players"), period: v.number(),
        stockKey: v.number(), description: v.string(), value: v.number(), resolved: v.boolean(),
        used: v.optional(v.boolean()), catalogCardId: v.optional(v.string()),
        chanceKind: v.optional(chanceKindValidator), debentureRule, forecast,
    }).index("by_game_period", ["gameId", "period"]).index("by_player_period", ["playerId", "period"]),
    gameCatalogs: defineTable({ gameId: v.id("games"), version: v.string(), cards: v.array(v.object({
        id: v.string(), stockKey: v.number(), value: v.number(), description: v.string(),
        chanceKind: v.optional(chanceKindValidator), debentureRule, forecast,
    })) }).index("by_game", ["gameId"]),
    gameActions: defineTable({ gameId: v.id("games"), period: v.number(), turn: v.number(),
        actorPlayerId: v.id("players"), action: v.union(actionValidator, v.object({
            kind: v.literal("government-loan"), insightId: v.id("playerInsights"),
        }), v.object({ kind: v.literal("debenture"), insightId: v.id("playerInsights"), stockKey: v.number() })),
        unitPrice: v.optional(v.number()), rightsIssueId: v.optional(v.id("playerInsights")),
        rightsStockKey: v.optional(v.number()), rightsHeld: v.optional(v.number()),
        achievement: v.optional(v.object({ cashOnly: v.optional(v.boolean()), allInStock: v.optional(v.number()),
            maxed: v.optional(v.boolean()), roleAfter: v.optional(companyRoleValidator),
            beforeWorth: v.optional(v.number()), afterWorth: v.optional(v.number()), roleLeaders: v.optional(v.array(v.id("players"))) })),
    }).index("by_game_period_turn", ["gameId", "period", "turn"]).index("by_actor", ["actorPlayerId"]),
    periodSummaries: defineTable({ gameId: v.id("games"), period: v.number(), opening: pricesValidator, settled: pricesValidator,
        achievementForecasts: v.optional(v.array(v.object({ playerId: v.id("players"), down: v.array(v.number()), bankrupt: v.array(v.number()) }))),
        unsuspended: v.optional(pricesValidator),
        netWorth: v.optional(v.array(v.object({ playerId: v.id("players"), value: v.number(),
            before: v.optional(v.number()), cashChange: v.optional(v.number()), cashAtClose: v.optional(v.boolean()),
            stockValues: v.optional(v.array(v.number())),
            stockQuotes: v.optional(v.array(v.object({
                stockKey: v.number(), before: v.number(), after: v.number(),
                quantity: v.optional(v.number()), frozen: v.optional(v.boolean()),
            }))) }))),
    }).index("by_game_period", ["gameId", "period"]),
    npcGameConfigs: defineTable({ gameId: v.id("games"), queue: v.array(personalityValidator),
        rosterSeed: v.string(), engineVersion: v.number(), tuningVersion: v.number(),
    }).index("by_game", ["gameId"]),
    npcStates: defineTable({ gameId: v.id("games"), playerId: v.id("players"), memory: v.string(), version: v.number(),
    }).index("by_player", ["playerId"]).index("by_game", ["gameId"]),
    npcTraces: defineTable({ gameId: v.id("games"), playerId: v.id("players"), period: v.number(), turn: v.number(),
        action: v.union(actionValidator, v.object({ kind: v.literal("government-loan"), insightId: v.string() }),
            v.object({ kind: v.union(v.literal("debenture"), v.literal("rights-issue")),
                insightId: v.string(), stockKey: v.number() })), reason: v.string(), diagnostic: v.optional(v.string()),
        elapsedMs: v.number(), attempts: v.number(), engineVersion: v.number(),
    }).index("by_game", ["gameId"]),
    npcTurns: defineTable({ gameId: v.id("games"), playerId: v.id("players"), period: v.number(), turn: v.number(),
        generation: v.string(), seed: v.string(), due: v.number(), enqueuedAt: v.number(), attempts: v.number(),
        lastError: v.optional(v.string()),
    }).index("by_game", ["gameId"]).index("by_due", ["due"]),
    feed: defineTable({
        gameId: v.id("games"), period: v.number(), title: v.string(),
        message: v.string(), imageRoot: v.string(), colour: v.string(),
        debenturePayout: v.optional(v.number()), redemptionName: v.optional(v.string()),
        cashBonus: v.optional(v.number()),
        stockKey: v.optional(v.number()), quantity: v.optional(v.number()),
        roleBefore: v.optional(companyRoleValidator), roleAfter: v.optional(companyRoleValidator),
        playerId: v.optional(v.id("players")), rightsDeclined: v.optional(v.boolean()),
        suspension: v.optional(v.object({ targeted: v.optional(v.array(v.id("players"))) })),
        portfolio: v.optional(v.object({ turn: v.number(), before: v.number(), after: v.number(),
            chanceKind: v.optional(chanceKindValidator) })),
        bargainRound: v.optional(v.number()), chartPeriod: v.optional(v.number()),
    }).index("by_game", ["gameId"])
        .index("by_game_period", ["gameId", "period"])
        .index("by_game_chart_period", ["gameId", "chartPeriod"]).index("by_player", ["playerId"]),
});
