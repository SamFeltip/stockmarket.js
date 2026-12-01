import { stockCatalog } from "../../stockmarket-shared/src/catalog";
import { techCompanies } from "../../stockmarket-shared/src/shared/tech-companies";

export const achievementStocks = [...stockCatalog.filter(({ display }) => display), ...techCompanies];

const stockIcons = [
    "M3 19h18M5 16v-5h4v5m2 0V8h4v8m2 0V4h3v12m-15-8 4-4",
    "M4 18h16M5 14l5-8 4 4 4-6m-2 0h3v4",
    "M3 17h18M6 13V8h3v5m3 0V3h3v10m3 0V6h2v7",
    "M3 18h18M4 14l6-3 4 2 6-8m-5 0h5v5",
    "M4 19h16M7 15l3-6 4 3 4-8m-3 0h4v4",
    "M4 20h16M5 16h3m2-2h3m2-3h3m-2-4 3-3 2 3",
    "M3 19h18M5 15l3-6 5 2 6-7m-4 0h4v4M7 5h2",
    "M4 19h16M6 15l2-5 4 3 7-9m-4 0h4v4M4 7h2",
    "M3 20h18M5 16l4-4 5 2 5-8m-5 0h5v5M6 7h3",
    "M3 19h18M4 14l4-3 5 1 7-7m-4 0h4v4M4 6h3",
    "M3 20h18M5 16l4-6 5 2 5-6m-4 0h4v4M5 6h2",
    "M3 19h18M5 15l5-3 4 2 6-9m-4 0h4v4M3 8h3",
];

const stockWins = achievementStocks.map(({ key, name }, index) => ({
    id: `win-stock-${key}` as const, name: `${name} Specialist`,
    description: `Win a game trading only ${name}.`, icon: stockIcons[index],
}));

export function qualifiesForTenMillion(pack: string | undefined, finalWorth: number)
{
    return (pack ?? "classic") === "classic" && finalWorth >= 10_000_000;
}

export const strategyRewards = {
    gettingStarted: [],
    beginner: [
        { id: "all-in-stock", name: "All In", description: "Have your entire net worth invested in one stock.",
            icon: "M12 3a9 9 0 1 1-9 9h9zM12 3v9h9m-18 0 9-9" },
        { id: "cash-at-close", name: "Cash Position", description: "Finish a trading period with your entire net worth in cash.",
            icon: "M3 5h18v14H3zm3 4h1m10 6h1m-3-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" },
        { id: "peer-pressure", name: "Peer Pressure", description: "Follow another player's buy in the same period, despite your own negative insight.",
            icon: "M4 7h6m-3-3v6m8-3h5m-2-2 2 2-2 2M5 15l4 3 4-2 6 4" },
        { id: "bankruptcy-all-in", name: "Against the Forecast", description: "Put your entire net worth in a stock your own insights say will go bankrupt.",
            icon: "M12 3 2 20h20zm0 6v5m0 3h.01M5 5l3 3" },
        { id: "small-positions", name: "Small Positions Only", description: "Finish a game after buying shares and never exceed 5,000 shares in any stock.",
            icon: "M4 5h16M4 19h16M7 15v-5m5 5v-5m5 5v-5" },
        { id: "always-down", name: "Managed Decline", description: "Finish a game with net worth that falls or stays at zero or below each period.",
            icon: "M3 7h4v4h5v4h5v4h4m-4-4 4 4-4 4" },
        { id: "same-price-sale", name: "Square Deal", description: "Sell shares in a later period for exactly what you paid for them.",
            icon: "M4 8h16M4 16h16M7 4l-3 4 3 4m10 0 3 4-3 4" },
    ],
    experienced: [
        { id: "all-stock-types", name: "One of Everything", description: "Own shares in every tradable stock at the same time.",
            icon: "M3 4h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" },
        { id: "rights-unowned", name: "Outside Rights", description: "Open a Rights Issue for a stock you don't own.",
            icon: "M4 3h10v16H4zm3 5h4m6 2h4m-2-2v4M7 14h3" },
        { id: "rights-decline", name: "After You", description: "Open a Rights Issue for a stock you own, then decline your offer.",
            icon: "M3 4h12v16H3zm3 5h6m-6 5h4m6-3h5m-2-2 2 2-2 2" },
        { id: "hold-declining", name: "Standing Firm", description: "End a period holding a stock your own insights said would fall.",
            icon: "M3 18h18M5 7l5 4 3-2 6 5m-4 0h4v-4M8 18v3m8-3v3" },
        { id: "copy-more", name: "One Better", description: "Buy the same stock later that period in a larger order than another player.",
            icon: "M3 13h7v7H3zm11-9h7v16h-7zM16 8h3m-1.5-1.5v3" },
        { id: "corner-stock", name: "Corner the Market", description: "Own every share available in one stock.",
            icon: "M3 3h6M3 3v6m18-6h-6m6 0v6M3 21h6m-6 0v-6m18 6h-6m6 0v-6M8 8h8v8H8z" },
        { id: "holder-exodus", name: "Seduced", description: "Buy despite a negative insight while someone else holds the stock, then see every holder fully sell it that period.",
            icon: "M7 8a2.5 2.5 0 1 1 3.5 0M10 3c3 0 3 3 3 5s1 2 2 2M5 12l3-3c1-1 3-1 4 1l2 3h3M8 11l-2 3 3 1c0 4 3 6 6 4l2-2c-1-2 0-4 2-5l1 3 3 1c-1 2-3 3-5 2" },
        { id: "tricked", name: "Tricked", description: "Buy a stock, see another player buy it, then sell all your shares in it that period.",
            icon: "M3 6h18M6 6v11h12V6m-9 5 3 3 5-5M9 20h6" },
        { id: "suspend-richer", name: "Level the Playing Field", description: "Suspend a rising share you don't own that a richer player holds.",
            icon: "M3 19h18M5 14l6-7 4 4 4-6m-3 0h3v4M8 17v5m3-5v5" },
        { id: "suspend-poorer", name: "Pull the Ladder Up Behind You", description: "Suspend a rising share you don't own that a poorer player holds.",
            icon: "M7 3v18m10-18v18M7 7h10m-10 5h10m-10 5h10M3 9V4m-2 2 2-2 2 2" },
        { id: "suspend-friend", name: "You've Got a Friend in Me", description: "Suspend a falling share you don't own that a poorer player holds.",
            icon: "m3 10 5-5 5 3 3-1 5 5-7 7-4-1-7-5m5-5 3 3 3-2" },
        { id: "suspend-empty", name: "Nobody's Business", description: "Suspend a stock that nobody owns.",
            icon: "M4 5h16v14H4zm3 10 3-3 3 3 4-5M3 20 21 3" },
        { id: "suspend-save", name: "Emergency Brake", description: "Suspend a share that would otherwise go bankrupt that period.",
            icon: "m8 3-5 5v8l5 5h8l5-5V8l-5-5zm1 6v6m6-6v6" },
        { id: "suspend-frozen-zero", name: "Still Frozen", description: "Use suspension to keep a stock at £0 when it would recover.",
            icon: "M12 3v18m-8-4 16-10M4 7l16 10M9 4l3 3 3-3m-6 16 3-3 3 3" },
        { id: "no-title-lead", name: "Power Without a Title", description: "Hold more shares than a current director or chairman of that stock while holding neither role.",
            icon: "M5 16v-5h14v5m-12 0v4m10-4v4M5 7l3-3 4 3 4-3 3 3m-5 6h4" },
        { id: "only-max", name: "Max or Pass", description: "Finish a game using the maximum on every buy or sell, and pass on all other turns.",
            icon: "M4 20h16M6 16V7m6 9V4m6 12V7M3 10l3-3 3 3m6 0 3-3 3 3" },
        { id: "late-lead-lost", name: "So Close", description: "Lead outright after the penultimate period and lose the game.",
            icon: "M3 19h18M4 14l5-5 4-4 4 9 4 2M9 19v-4m6 4v-3" },
    ],
    expert: [
        { id: "classic-five-million", name: "Five Million Club", description: "Finish a Classic game with at least £5 million net worth.",
            icon: "M4 5h16v14H4zm11 3h-5v4h4v4H9m8-8h.01m-10 8h.01" },
        { id: "rights-round-trip", name: "Rights Round Trip", description: "Buy a stock from zero holdings, open a Rights Issue for it, then sell all your shares that period.",
            icon: "M6 7h12l-3-3m3 3-3 3M18 17H6l3 3m-3-3 3-3M3 10v4m18-4v4" },
        { id: "coasting", name: "Coasting", description: "Pass every turn in the final period and still win.",
            icon: "M3 15h18M5 11l4-4 4 3 6-4m-4 0h4v4M8 18v3m8-3v3" },
        { id: "always-up", name: "Steady Climb", description: "Settle every period with more net worth than you started it with.",
            icon: "M3 19h4v-4h5v-4h5V7h4m-4-4 4 4-4 4" },
        { id: "market-leader", name: "Follow the Leader", description: "Buy a stock first in a period and have every other player buy it later that period.",
            icon: "M4 8h16m-4-4 4 4-4 4M4 15h8m-3-3 3 3-3 3m7-2h4" },
        { id: "win-by-thousand", name: "By a Thousand", description: "Win with exactly £1,000 more net worth than second place.",
            icon: "M3 19h18M5 19v-7h6v7m2 0V6h6v13M8 8h1m6-5h2" },
    ],
    wolfOfWallStreet: [
        { id: "classic-ten-million", name: "Ten Million Club", description: "Finish a Classic game with at least £10 million net worth.",
            icon: "M3 5h18v14H3zm4 5 2-2v8m4-6a2 2 0 0 1 4 0v4a2 2 0 0 1-4 0z" },
        { id: "all-lows", name: "Buy the Dips", description: "Buy each stock at its lowest positive tradable price in the game.",
            icon: "M3 5l5 9 4-4 4 8 5-13M3 21h18M6 18h4m4 1h4" },
        { id: "all-highs", name: "Sell the Peaks", description: "Sell each stock at its highest tradable price in the game.",
            icon: "M3 18l5-9 4 4 4-8 5 13M3 21h18M6 5h4m4-3h4" },
        ...stockWins,
    ],
} as const;

export type Strategy = typeof strategyRewards[keyof typeof strategyRewards][number]["id"];
