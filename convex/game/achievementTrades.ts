import type { Doc as Document_ } from "../_generated/dataModel";
import type { Milestone } from "../../shared/achievement-milestones";

export type Action = Pick<Document_<"gameActions">, "period" | "action" | "rightsIssueId" | "unitPrice">;

export type Summary = Pick<Document_<"periodSummaries">, "period" | "opening" | "settled" | "netWorth">;

interface Lot {
    quantity: number;
    cost?: number;
    period: number;
    closes: number;
    zeroCloses: number;
    wentBankrupt: boolean;
}

export interface Position {
    lots: Lot[];
    closes: number;
}

function sellShares(positions: Map<number, Position>, stock: number, quantity: number,
    period: number, price: number | undefined, earned: Set<Milestone>)
{
    const position = positions.get(stock);
    if (!position)
    {
        return;
    }

    // Count the oldest purchased shares as sold first.
    for (const lot of position.lots)
    {
        const sold = Math.min(lot.quantity, quantity);
        if (sold > 0 && lot.period < period && price !== undefined && price === lot.cost)
        {
            earned.add("same-price-sale");
        }

        lot.quantity -= sold;
        quantity -= sold;
    }

    position.lots = position.lots.filter((lot) => lot.quantity > 0);

    if (position.lots.length === 0)
    {
        positions.delete(stock);
    }
}

export function replayTrades(actions: readonly Action[], positions: Map<number, Position>, earned: Set<Milestone>)
{
    const buys = new Set<number>();
    const sells = new Set<number>();
    for (const { action, unitPrice, period } of actions)
    {
        switch (action.kind)
        {
            case "buy": {
                buys.add(action.stockKey);

                if (sells.has(action.stockKey))
                {
                    earned.add("sell-buy");
                }

                const position = positions.get(action.stockKey) ?? { closes: 0, lots: [] };

                position.lots.push({
                    quantity: action.quantity, cost: unitPrice, period, closes: 0, zeroCloses: 0, wentBankrupt: false,
                });
                positions.set(action.stockKey, position);
                break;
            }
            case "sell": {
                sells.add(action.stockKey);

                if (buys.has(action.stockKey))
                {
                    earned.add("buy-sell");
                }

                sellShares(positions, action.stockKey, action.quantity, period, unitPrice, earned);
                break;
            }
            case "debenture": {
                positions.delete(action.stockKey);
                break;
            }
        }
    }

    return buys.size > 0;
}

export function settleHoldings(positions: ReadonlyMap<number, Position>, summary: Summary, earned: Set<Milestone>)
{
    const opening = new Map(summary.opening.map(({ stockKey, value }) => [stockKey, value]));
    const settled = new Map(summary.settled.map(({ stockKey, value }) => [stockKey, value]));
    for (const [stock, position] of positions)
    {
        const close = settled.get(stock);
        const collapse = close === 0 && (opening.get(stock) ?? 0) > 0;

        position.closes += 1;

        for (const lot of position.lots)
        {
            lot.closes += 1;

            if (lot.closes >= 3)
            {
                earned.add("three-period-hold");
            }

            if (collapse)
            {
                lot.wentBankrupt = true;
                earned.add("bankrupt");
            }

            lot.zeroCloses = close === 0 && lot.wentBankrupt ? lot.zeroCloses + 1 : 0;

            if (lot.zeroCloses >= 3)
            {
                earned.add("bankrupt-three");
            }

            if (lot.wentBankrupt && close !== undefined && lot.cost !== undefined && close > lot.cost)
            {
                earned.add("bankrupt-rebound");
            }
        }
    }

    return [...positions.values()].some(({ closes }) => closes >= 2);
}
