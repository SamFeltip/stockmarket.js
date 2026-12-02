import type { Board, Player } from "./display-types";
import type { ChartTrade } from "./price-history";

export type Worth = Record<string, number | undefined>;

interface StockWorthChange {
    stock: Board["stocks"][number];
    change: number;
    quote?: { before: number; after: number };
}

interface StockReveal {
    playerId: string;
    stock?: Board["stocks"][number];
    changes: number[];
    prices?: number[];
}

export interface PortfolioPoint {
    round: number;
    worth: Worth;
    stockMoves?: Record<string, StockWorthChange[]>;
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

function interpolate(values: number[], progress: number)
{
    const index = progress * (values.length - 1);
    const start = values[Math.floor(index)];
    const end = values[Math.ceil(index)];

    return start + (end - start) * (index % 1);
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;

export function portfolioReveals(board: Board, tradePlayerId: TradePlayerId, revealStart: number)
{
    const stocks = new Map(board.stocks.map((stock) => [stock.key, stock]));
    const visibleStocks = board.stocks.filter((stock) => stock.display);
    const pricesByRound = new Map(board.game.priceHistory?.map((entry) => [entry.period, entry]));
    const legacyShares = historicalHoldings(board, tradePlayerId);

    return (round: number, openingWorth: Worth, snapshot?: ReadonlyMap<string, SettlementEntry>): PortfolioPoint[] =>
    {
        const period = round - 1;
        const reveals: StockReveal[] = [];
        const entries = [...snapshot?.values() ?? []];
        const stageCount = Math.max(0, ...entries.map(({ stockValues }) => stockValues?.length ?? 0));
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
            for (const [playerId, entry] of snapshot ?? [])
            {
                const opening = stage === 0 ? entry.before : entry.stockValues?.[stage - 1];
                const closing = entry.stockValues?.[stage];
                if (opening === undefined || closing === undefined)
                {
                    continue;
                }

                const quote = entry.stockQuotes?.[stage];
                const before = quote?.before ?? marketOpen;
                const after = quote?.after ?? marketClose;
                const frozen = quote?.frozen ?? (after !== marketClose);
                const change = closing - opening;
                let prices = before === undefined || after === undefined ? undefined : [before, after];
                let changes = [0, change];
                if (cardPrices.length > 1 && !frozen && before !== undefined && after !== undefined)
                {
                    const player = board.players.find(({ _id }) => _id === playerId);
                    const quantity = quote?.quantity ?? impliedShares(change, after - before)
                      ?? (before === after && stock && player ? legacyShares(player, stock.key, round) : undefined);
                    if (quantity !== undefined)
                    {
                        const intermediate = cardPrices.slice(0, -1);

                        prices = [before, ...intermediate, after];
                        changes = [0, ...intermediate.map((price) => quantity * (price - before)), change];
                    }
                }

                if (changes.some((value) => roundMoney(value) !== 0))
                {
                    reveals.push({ stock, playerId, changes, prices });
                }
            }
        }

        // Sample at every stock's card endpoint. Between endpoints, interpolate each stock on its own timeline.
        const stops = new Set<number>();
        for (const { changes } of reveals)
        {
            for (let index = 1; index < changes.length; index++)
            {
                stops.add(index / (changes.length - 1));
            }
        }

        const progress = [0, ...Array.from(stops).sort((a, b) => a - b)];

        return progress.slice(1).map((position, index) =>
        {
            const previous = progress[index];
            const worth = { ...openingWorth };
            const stockMoves: Record<string, StockWorthChange[]> = {};
            for (const { stock, playerId, changes, prices } of reveals)
            {
                const opening = worth[playerId];
                if (opening === undefined)
                {
                    continue;
                }

                const currentChange = roundMoney(interpolate(changes, position));
                const change = roundMoney(currentChange - roundMoney(interpolate(changes, previous)));

                worth[playerId] = roundMoney(opening + currentChange);

                if (stock && change)
                {
                    const moves = stockMoves[playerId] ?? [];

                    moves.push({ stock, change, quote: prices && {
                        before: interpolate(prices, previous), after: interpolate(prices, position),
                    } });
                    stockMoves[playerId] = moves;
                }
            }

            return { round: position === 1 ? round : period + revealStart + (1 - revealStart) * position,
                worth, stockMoves };
        });
    };
}
