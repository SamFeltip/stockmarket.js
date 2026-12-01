import { strategyRewards } from "./achievement-strategies";
import { extraRewards, type Milestone } from "./achievement-milestones";

export interface AchievementFacts {
    buys: number;
    sells: number;
    bought: number;
    largestBuy: number;
    stocks: { key: number; purchases: number }[];
    cashCard: boolean;
    rightsBought: boolean;
    rightsOpened: boolean;
    debenture: boolean;
    director: boolean;
    chaired: number;
    boardroomDouble: boolean;
    bestPeriodReturn: number;
    finalReturn: number | null;
    rank: number | null;
    wasLast: boolean;
    milestones: ReadonlySet<Milestone>;
}

const baseTiers = {
    gettingStarted: [
        { id: "first-buy", name: "First Buy", description: "Buy shares for the first time.", icon: "M3 19h18M5 15l5-5 4 3 6-7m-5 0h5v5", earned: (f) => f.buys >= 1 },
        { id: "first-sale", name: "First Sale", description: "Sell shares for the first time.", icon: "M3 18h18M4 8h11m-4-4 4 4-4 4m8-7v8", earned: (f) => f.sells >= 1 },
        { id: "spread-bets", name: "Spread Your Bets", description: "Buy shares in 2 different stocks in one game.", icon: "M3 4h7v15H3zM14 8h7v11h-7zM6 8h1m10 4h1", earned: (f) => f.stocks.length >= 2 },
        { id: "three-trades", name: "Trading Rhythm", description: "Make 3 purchases or sales in one game.", icon: "M2 12h4l3-7 4 14 3-7h6", earned: (f) => f.buys + f.sells >= 3 },
        { id: "cash-card", name: "Cash Injection", description: "Play a Government Loan or Print Money card.", icon: "M2 6h20v12H2zM12 9v6m-3-3h6", earned: (f) => f.cashCard },
        { id: "rights-buy", name: "On Offer", description: "Buy shares through a Rights Issue.", icon: "M3 5h8l10 10-6 6L3 9zM7 8h.01m7 5v4m-2-2h4", earned: (f) => f.rightsBought },
        { id: "rights-open", name: "Rights Reserved", description: "Open a Rights Issue by playing the card.", icon: "M4 3h11v18H4zM8 8h3m-3 4h3m6 0h5m-2-2 2 2-2 2", earned: (f) => f.rightsOpened },
        { id: "debenture", name: "Second Life", description: "Redeem shares with a Debenture or Bankruptcy Buyout.", icon: "M20 12a8 8 0 1 1-3-6m3-3v5h-5M9 12l2 2 4-4", earned: (f) => f.debenture },
        { id: "finish", name: "Closing Bell", description: "Finish a game.", icon: "M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zm6 3a2 2 0 0 0 4 0M12 2v1", earned: (f) => f.finalReturn !== null },
        { id: "profit", name: "In the Green", description: "Finish with more than your opening cash.", icon: "M12 21v-9M12 16C5 16 3 12 3 7c5 0 9 2 9 9Zm0-3c0-5 3-8 9-9 0 5-3 9-9 9Z", earned: (f) => f.finalReturn !== null && f.finalReturn > 1 },
    ],
    beginner: [
        { id: "three-stocks", name: "Portfolio Builder", description: "Buy shares in 3 different stocks in one game.", icon: "M3 20h4v-7H3zm7 0h4V9h-4zm7 0h4V4h-4z", earned: (f) => f.stocks.length >= 3 },
        { id: "volume", name: "Volume Trader", description: "Buy 25,000 shares across one game.", icon: "m2 7 10-4 10 4-10 4zm0 5 10 4 10-4M2 17l10 4 10-4", earned: (f) => f.bought >= 25_000 },
        { id: "profit-25", name: "Solid Return", description: "Finish at least 25% above your opening cash.", icon: "M5 19 19 5M9 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm10 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z", earned: (f) => (f.finalReturn ?? 0) >= 1.25 },
        { id: "win", name: "Top of the Market", description: "Finish in first place.", icon: "M7 3h10v6a5 5 0 0 1-10 0zm0 2H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4m-4 2v6m-4 0h8", earned: (f) => f.rank === 1 },
        { id: "three-sales", name: "Taking Profits", description: "Make 3 sales in one game.", icon: "M4 20h16M5 15h2m4 0h2m4 0h2M6 11V5m6 6V5m6 6V5m-9 3-3 3-3-3m12 0-3 3-3-3m12 0-3 3-3-3", earned: (f) => f.sells >= 3 },
        { id: "large-buy", name: "Big Order", description: "Buy 10,000 shares in a single purchase.", icon: "M3 7h18v13H3zM8 7V4h8v3m-13 5h18m-11 0v3h4v-3", earned: (f) => f.largestBuy >= 10_000 },
        { id: "period-ten", name: "Strong Quarter", description: "Gain at least 10% in net worth at a single period settlement.", icon: "M3 20h18M5 16l5-5 4 2 6-7m-4 0h4v4M5 5h.01M8 8h.01", earned: (f) => f.bestPeriodReturn >= 0.1 },
    ],
    experienced: [
        { id: "five-stocks", name: "Across the Market", description: "Buy shares in 5 different stocks in one game.", icon: "M2 20h20M4 20v-7h5v7M9 20V8h6v12m0 0V4h5v16M6 16h1m4-5h2m4-4h1", earned: (f) => f.stocks.length >= 5 },
        { id: "hundred-thousand", name: "Heavyweight", description: "Buy 100,000 shares across one game.", icon: "M4 9v6m16-6v6M2 12h20M4 7h4v10H4zm12 0h4v10h-4z", earned: (f) => f.bought >= 100_000 },
        { id: "period-fifty", name: "Market Surge", description: "Gain at least 50% in net worth at a single period settlement.", icon: "M4 20v-4m5 4v-7m5 7v-9m5 9V5m-4 4 4-4 3 3", earned: (f) => f.bestPeriodReturn >= 0.5 },
        { id: "profit-50", name: "Fifty Up", description: "Finish at least 50% above your opening cash.", icon: "M4 20h16M12 16V3m-5 5 5-5 5 5M7 16v-3m10 3v-3", earned: (f) => (f.finalReturn ?? 0) >= 1.5 },
        { id: "double", name: "Double Your Money", description: "Finish with at least twice your opening cash.", icon: "M3 5h15v11H3zm3 14h15V8M12 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z", earned: (f) => (f.finalReturn ?? 0) >= 2 },
        { id: "ten-trades", name: "Regular Trader", description: "Make 10 purchases or sales in one game.", icon: "M3 4h18v16H3zM3 8h18m-14 4h4m-4 4h9m-1-4h2", earned: (f) => f.buys + f.sells >= 10 },
        { id: "director", name: "Seat at the Table", description: "Become a company director during a trade.", icon: "M7 13V5h10v8M4 13h16v4H4zM7 17v4m10-4v4", earned: (f) => f.director },
        { id: "chairman", name: "Chair the Board", description: "Become a company chairman during a trade.", icon: "m3 6 5 4 4-6 4 6 5-4-2 10H5zM5 20h14", earned: (f) => f.chaired >= 1 },
    ],
    expert: [
        { id: "twenty-trades", name: "Market Maker", description: "Make 20 purchases or sales in one game.", icon: "M13 2 4 13h7l-1 9 10-12h-7z", earned: (f) => f.buys + f.sells >= 20 },
        { id: "ten-sales", name: "Exit Strategy", description: "Make 10 sales in one game.", icon: "M11 4H4v16h7m0-8h10m-4-4 4 4-4 4", earned: (f) => f.sells >= 10 },
        { id: "two-chairs", name: "Boardroom Double", description: "Be chairman of 2 different companies at the same time.", icon: "m2 5 3 3 3-4 3 4-1 5H3zm10 6 3 3 3-4 4 4-1 6h-8z", earned: (f) => f.boardroomDouble },
        { id: "comeback", name: "Comeback Kid", description: "Win after having the lowest net worth outright at an earlier settlement.", icon: "M3 8a9 9 0 1 1 2 11M3 3v5h5m1 6 3-4 3 3 3-5", earned: (f) => f.rank === 1 && f.wasLast },
        { id: "triple", name: "Threefold", description: "Finish with at least three times your opening cash.", icon: "M12 3 3 8l9 5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5", earned: (f) => (f.finalReturn ?? 0) >= 3 },
    ],
    wolfOfWallStreet: [],
} as const satisfies Record<string, readonly AchievementRule[]>;

export interface Achievement { id: string; name: string; description: string; icon: string }

interface AchievementRule extends Achievement { earned: (facts: AchievementFacts) => boolean }

const tierNames = {
    gettingStarted: "Getting started",
    beginner: "Beginner",
    experienced: "Experienced",
    expert: "Expert",
    wolfOfWallStreet: "Wolf of Wall Street",
} satisfies Record<keyof typeof baseTiers, string>;

export const achievementTiers = (Object.keys(tierNames) as (keyof typeof tierNames)[]).map((tier) => ({
    name: tierNames[tier],
    rewards: [
        ...baseTiers[tier],
        ...[...extraRewards[tier], ...strategyRewards[tier]].map((reward): AchievementRule => ({
            ...reward, earned: (facts) => facts.milestones.has(reward.id),
        })),
    ],
}));

export const achievements = achievementTiers.flatMap(({ rewards }) => rewards);

// Each ladder is ordered from lowest to highest notification priority.
const notificationLadders = {
    buying: [
        "first-buy", "rights-buy", "sell-buy", "spread-bets", "large-buy", "small-positions", "three-stocks",
        "copy-more", "volume", "five-stocks", "all-stock-types", "hundred-thousand", "corner-stock",
        "market-leader", "all-lows",
    ],
    selling: ["first-sale", "buy-sell", "three-sales", "same-price-sale", "tricked", "ten-sales", "all-highs"],
    negativeInsights: ["hold-declining", "peer-pressure", "holder-exodus", "bankruptcy-all-in"],
    tradeCount: ["three-trades", "ten-trades", "twenty-trades"],
    chairmanships: ["chairman", "two-chairs"],
    settlementReturn: ["period-ten", "period-fifty"],
    finalReturn: ["profit", "profit-25", "profit-50", "double", "triple"],
    passedPeriods: ["one-pass-period", "two-pass-periods"],
    npcOpponents: ["npc-only", "five-npcs"],
    humanOpponents: ["multiplayer", "five-humans"],
    bankruptcyDuration: ["bankrupt", "bankrupt-three"],
    cashDuration: ["cash-at-close", "cash-period"],
    minimumWorth: ["low-worth", "zero-worth"],
    classicWorth: ["classic-million", "classic-five-million", "classic-ten-million"],
};

export function achievementNotifications(earned: readonly string[])
{
    const announced = new Set(earned);
    for (const ladder of Object.values(notificationLadders))
    {
        const highest = ladder.findLastIndex((id) => announced.has(id));
        for (const id of ladder.slice(0, Math.max(0, highest)))
        {
            announced.delete(id);
        }
    }

    if (announced.has("bankruptcy-all-in"))
    {
        announced.delete("all-in-stock");
    }

    return announced;
}
