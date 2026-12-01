import type { Strategy } from "./achievement-strategies";
import type { PersonalityId } from "../packages/game-contracts/src";
import { roster } from "../../stockmarket-shared/src/npc-catalog";

export const spectatorAchievementId = "spectate";

const npcIcons = {
    frankie: "M3 20h18M5 20V10h14v10M3 10l9-6 9 6M9 20v-6h6v6",
    casey: "M8 3H4v13h4m2 5h10V8H10zm3-8h4m-4 4h4",
    ada: "M5 3h14v18H5zm0 5h14m-10 4h6m-6 4h6",
    felix: "m3 4 7 4h4l7-4-2 10-7 6-7-6zm5 9h.01m8 0h.01m-5 3h2",
    morgan: "M3 20 15 8m-8 4 5 5m3-9 5-4-1 6-4-2Z",
    sophie: "m5 3 7 4 7-4v8c0 4-3 7-7 10-4-3-7-6-7-10zm4 9 2 2 4-4",
    jamie: "M4 20h16M6 20v-7h4v7m4 0V8h4v12M5 9l5-5 4 2 4-3",
    luke: "M4 15h16M7 15l2-6h6l2 6m-9 5h8M12 3v3",
    jane: "M4 17h16M6 13l4-3 3 1 5-5m-4 0h4v4M8 21h8",
} satisfies Record<PersonalityId, string>;

const npcAchievementTiers = {
    frankie: "beginner",
    casey: "experienced",
    ada: "experienced",
    felix: "experienced",
    morgan: "expert",
    sophie: "expert",
    jamie: "wolfOfWallStreet",
    luke: "wolfOfWallStreet",
    jane: "wolfOfWallStreet",
} satisfies Record<PersonalityId, "beginner" | "experienced" | "expert" | "wolfOfWallStreet">;

function npcRewards(tier: typeof npcAchievementTiers[PersonalityId])
{
    return roster.filter(({ id }) => npcAchievementTiers[id] === tier).map(({ id, name }) => ({
        id: `beat-${id}` as const, name: `Beat ${name}`, description: `Finish with a higher net worth than ${name}.`,
        icon: npcIcons[id],
    }));
}

export const extraRewards = {
    gettingStarted: [
        { id: "npc-only", name: "Human vs Machine", description: "Finish a game with only NPC opponents.",
            icon: "M5 8h14v11H5zm7-5v5M8 13h.01m8 0h.01m-6 3h4" },
        { id: "multiplayer", name: "In Good Company", description: "Finish a game with at least one other human player.",
            icon: "M7 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm10 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 19v-2a5 5 0 0 1 10 0v2m0-2a5 5 0 0 1 10 0v2" },
        { id: spectatorAchievementId, name: "Market Watch", description: "Open the spectator view of a game that has started.",
            icon: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" },
        { id: "full-table", name: "Table for Six", description: "Finish a game with six players, including humans or NPCs.",
            icon: "M3 5h18v14H3zm4 4h.01m5 0h.01m5 0h.01M7 15h.01m5 0h.01m5 0h.01" },
        { id: "tv-game", name: "On the Big Screen", description: "Finish a game hosted by the TV spectator app.",
            icon: "M2 6h20v13H2zm6 16h8M8 2l4 4 4-4" },
    ],
    beginner: [
        { id: "one-pass-period", name: "Sit This One Out", description: "Pass every turn of a settled trading period without trading.",
            icon: "M9 5H6v14h3zm9 0h-3v14h3z" },
        { id: "sell-buy", name: "Buy It Back", description: "Sell a stock and buy it back in the same period.",
            icon: "M3 8h16m-4-4 4 4-4 4M21 16H5m4-4-4 4 4 4" },
        { id: "buy-sell", name: "Quick Flip", description: "Buy a stock and sell it in the same period.",
            icon: "M12 3v14m-5-5 5 5 5-5M4 21h16m-5-15 3-3 3 3" },
        { id: "bankrupt", name: "Bad Stock Day", description: "Own shares you bought when the company closes at £0.",
            icon: "M3 5l6 5 4-2 7 8m-5 0h5v-5M3 20h18" },
        { id: "low-worth", name: "On the Brink", description: "Drop to £1,000 net worth or less during a game.",
            icon: "M3 5h18v14H3zm12 4c-3-2-6 0-4 5l-1 2h6m-7-4h5" },
        { id: "zero-worth", name: "Wiped Out", description: "Reach exactly £0 net worth during a game.",
            icon: "M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-12 5 10-10" },
        { id: "top-earner", name: "Trader of the Period", description: "Gain more net worth than every other player in one settled period.",
            icon: "M4 19h16M5 15l6-6 4 2 5-7m-4 0h4v4M4 5h2" },
        ...npcRewards("beginner"),
    ],
    experienced: [
        { id: "five-npcs", name: "Against the Machines", description: "Finish a game against five NPCs.",
            icon: "M3 8h18v12H3zm9-5v5M7 13h.01m5 0h.01m5 0h.01m-7 4h4" },
        { id: "five-humans", name: "Full House", description: "Finish a game against five other human players.",
            icon: "m2 10 10-7 10 7M5 9v12h14V9M8 13h.01m4 0h.01m4 0h.01M8 17h.01m4 0h.01m4 0h.01" },
        { id: "two-pass-periods", name: "On the Sidelines", description: "Pass every turn for two settled trading periods in a row.",
            icon: "M4 5v14m5-14v14m6-14v14m5-14v14M3 3h7m4 0h7" },
        { id: "three-period-hold", name: "Patient Investor", description: "Hold shares from one purchase through three consecutive period closes.",
            icon: "M5 3h14M5 21h14M7 3v5l5 4-5 4v5m10-18v5l-5 4 5 4v5" },
        { id: "cash-period", name: "Cash Only", description: "Keep no shares from the start to the end of a full trading period.",
            icon: "M2 7h20v10H2zm4 3h1m10 4h1m-3-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" },
        { id: "classic-million", name: "Classic Millionaire", description: "Reach £1 million net worth in a Classic game.",
            icon: "M4 19h16V6H4zm4-4v-5l4 3 4-3v5M8 3h8" },
        { id: "million-crash", name: "From Riches to Rags", description: "Reach £1 million net worth, then fall below £20,000 in the same game.",
            icon: "M3 20h18M4 15l7-11 7 11m-5-1 5 1 1-5" },
        ...npcRewards("experienced"),
    ],
    expert: [
        { id: "bankrupt-three", name: "Still at Zero", description: "Hold purchased shares through three consecutive £0 closes, starting with bankruptcy.",
            icon: "M3 20h18M4 6l5 5 4 1 4 4h3m-13 4v-3m5 3v-3m6 3v-2" },
        { id: "bankrupt-rebound", name: "Back from Zero", description: "Hold purchased shares through bankruptcy until they close above your purchase price.",
            icon: "M3 5l6 13 5-5 3 1 4-7m-4 0h4v4M3 21h18" },
        { id: "short-holds", name: "No Attachments", description: "Finish a game after trading, without carrying a stock through two consecutive period closes.",
            icon: "M5 9h14M5 15h14M8 5l-4 4 4 4m8-2 4 4-4 4" },
        { id: "zero-and-million", name: "Both Extremes", description: "Reach both £0 and £1 million net worth in the same game, in either order.",
            icon: "M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4" },
        { id: "cash-top-earner", name: "Cash Is King", description: "End trading with no shares and earn more that period than every other player.",
            icon: "m3 7 5 4 4-6 4 6 5-4-2 11H5zm5 8h8m-4-3v4" },
        ...npcRewards("expert"),
    ],
    wolfOfWallStreet: [
        ...npcRewards("wolfOfWallStreet"),
    ],
} as const;

export type Milestone = typeof extraRewards[keyof typeof extraRewards][number]["id"] | Strategy;
