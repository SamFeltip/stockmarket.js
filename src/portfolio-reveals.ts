import type { Board, Player } from "./display-types";
import type { ChartTrade } from "./price-history";

export type Worth = Record<string, number | undefined>;

interface StockWorthChange {
    stock: Board["stocks"][number];
    change: number;
    quote?: { before: number; after: number };
}

interface StockRevealPoint {
    worth: Worth;
    stockMoves: Record<string, StockWorthChange>;
}

export interface PortfolioPoint {
    round: number;
    worth: Worth;
    stockMoves?: Record<string, StockWorthChange>;
}

type TradePlayerId = (trade: ChartTrade, players: Player[]) => string | undefined;
type SettlementEntry = NonNullable<Board["portfolioHistory"]>[number]["netWorth"][number];

function historicalHoldings(board: Board, tradePlayerId: TradePlayerId)
{
    const trades = new Map<number, { round: number; playerId?: string; quantity: number }[]>();
    for (const trade of board.trades ?? [])
    {
        const stockTrades = trades.get(trade.stockKey) ?? [];

        const playerId = tradePlayerId(trade, board.players);

        stockTrades.push({ round: trade.period + 1, playerId, quantity: trade.quantity });
        trades.set(trade.stockKey, stockTrades);
    }

    return (player: Player, stockKey: number, round: number) =>
    {
        const stockTrades = trades.get(stockKey) ?? [];
        if (stockTrades.some((trade) => !trade.playerId))
        {
            return undefined;
        }

        const current = player.holdings.find((holding) => holding.stockKey === stockKey)?.quantity ?? 0;
        let recorded = 0;
        let held = 0;
        for (const trade of stockTrades.filter((item) => item.playerId === player._id))
        {
            recorded += trade.quantity;
            held += trade.round <= round ? trade.quantity : 0;
        }

        // Seats start without shares. Incomplete trade histories cannot establish a historical position.
        return recorded === current && held >= 0 ? held : undefined;
    };
}

function impliedShares(worthChange: number, priceChange: number)
{
    const quantity = Math.round(worthChange / priceChange);

    return priceChange && quantity >= 0 && Math.abs(worthChange - quantity * priceChange) < 0.005
        ? quantity : undefined;
}

export function portfolioReveals(board: Board, tradePlayerId: TradePlayerId, revealStart: number)
{
    const stocks = new Map(board.stocks.map((stock) => [stock.key, stock]));
    const visibleStocks = board.stocks.filter((stock) => stock.display);
    const pricesByRound = new Map(board.game.priceHistory?.map((entry) => [entry.period, entry]));
    const legacyShares = historicalHoldings(board, tradePlayerId);

    return (round: number, snapshot?: ReadonlyMap<string, SettlementEntry>) =>
    {
        const period = round - 1;
        const rows: StockRevealPoint[] = [];
        const entries = [...snapshot?.values() ?? []];
        const stageLengths = entries.map(({ stockValues }) => stockValues?.length ?? 0);
        const stageCount = Math.max(0, ...stageLengths);
        const market = pricesByRound.get(round);
        const stockQuotes = entries.find((entry) => entry.stockQuotes?.length)?.stockQuotes;
        for (let stage = 0; stage < stageCount; stage++)
        {
            const stockKey = stockQuotes?.[stage]?.stockKey
              ?? (stageCount === visibleStocks.length ? visibleStocks[stage]?.key : undefined);
            const stock = stockKey === undefined ? undefined : stocks.get(stockKey);
            const cardPrices = market?.steps?.find((step) => step.stockKey === stockKey)?.values ?? [];
            const marketOpen = pricesByRound.get(period)?.prices.find((price) => price.stockKey === stockKey)?.value;
            const marketClose = market?.prices.find((price) => price.stockKey === stockKey)?.value;
            const cardCount = Math.max(1, cardPrices.length);
            const points = Array.from({ length: cardCount }, (): StockRevealPoint => ({ worth: {}, stockMoves: {} }));
            let changed = false;
            for (const player of board.players)
            {
                const entry = snapshot?.get(player._id);
                const opening = stage === 0 ? entry?.before : entry?.stockValues?.[stage - 1];
                const closing = entry?.stockValues?.[stage];
                const quote = entry?.stockQuotes?.[stage];
                const before = quote?.before ?? marketOpen;
                const after = quote?.after ?? marketClose;
                const frozen = quote?.frozen ?? (after !== marketClose);
                let previousWorth = opening;
                let previousPrice = before;
                let quantity = quote?.quantity;
                if (cardCount > 1 && !frozen && quantity === undefined && stock
                  && opening !== undefined && closing !== undefined && before !== undefined && after !== undefined)
                {
                    quantity = impliedShares(closing - opening, after - before)
                      ?? (before === after ? legacyShares(player, stock.key, round) : undefined);
                }

                for (const [index, point] of points.entries())
                {
                    const lastCard = index === cardCount - 1;
                    const price = lastCard ? after : (frozen || quantity === undefined ? before : cardPrices[index]);
                    const change = before === undefined || price === undefined || quantity === undefined
                        ? 0 : quantity * (price - before);
                    const previewWorth = opening === undefined ? undefined : opening + change;
                    const worth = lastCard ? closing : previewWorth;

                    point.worth[player._id] = worth;
                    changed ||= worth !== previousWorth;

                    if (stock && worth !== undefined && previousWorth !== undefined && worth !== previousWorth)
                    {
                        point.stockMoves[player._id] = {
                            stock, change: worth - previousWorth,
                            quote: previousPrice === undefined || price === undefined ? undefined
                                : { before: previousPrice, after: price },
                        };
                    }

                    previousWorth = worth;
                    previousPrice = price;
                }
            }

            if (changed)
            {
                rows.push(...points);
            }
        }

        // Give each card the same horizontal space and reserve the last slot for settlement cash.
        return rows.map((point, index) => ({ ...point,
            round: period + revealStart + (1 - revealStart) * (index + 1) / (rows.length + 1),
        }));
    };
}
