import type { Doc as Document_ } from "../_generated/dataModel";
import type { Milestone } from "../../shared/achievement-milestones";
import { byPeriod } from "./achievementHistory";

type Action = Document_<"gameActions">;
type Feed = Document_<"feed">;
type Summary = Document_<"periodSummaries">;

interface TradingStock {
    positions: Map<string, number>;
    buys: { id: string; quantity: number }[];
    exitQuantity: Set<string>;
    potentialExits: Set<string>[];
    ownBuy: boolean;
    ownBuyFromZero: boolean;
    ownRights: boolean;
    followed: boolean;
}

function stockState(positions: Map<string, number>): TradingStock
{
    return { positions, buys: [], exitQuantity: new Set(), potentialExits: [], ownBuy: false,
        ownBuyFromZero: false, ownRights: false, followed: false };
}

function buy(earned: Set<Milestone>, state: TradingStock, entry: Action, own: boolean, negative: boolean)
{
    const { actorPlayerId: id, action } = entry;
    if (action.kind !== "buy")
    {
        return;
    }

    const previous = state.positions.get(id) ?? 0;
    if (own)
    {
        const previousBuys = state.buys.filter((buyer) => buyer.id !== id);
        const previousHolders = [...state.positions.keys()].filter((holder) => holder !== id);
        if (previousBuys.some(({ quantity }) => quantity < action.quantity))
        {
            earned.add("copy-more");
        }

        if (negative && previousBuys.length > 0)
        {
            earned.add("peer-pressure");
        }

        if (negative && previousHolders.length > 0)
        {
            state.potentialExits.push(new Set([id, ...previousHolders]));
        }

        state.ownBuy = true;
        state.ownBuyFromZero ||= previous === 0 && entry.rightsIssueId === undefined;
    }
    else
    {
        state.followed ||= state.ownBuy;
    }

    state.buys.push({ id, quantity: action.quantity });
    state.positions.set(id, previous + action.quantity);
    state.exitQuantity.delete(id);
}

function sell(earned: Set<Milestone>, state: TradingStock, entry: Action, own: boolean)
{
    const { actorPlayerId: id, action } = entry;
    const remaining = (state.positions.get(id) ?? 0) - (action.kind === "sell" ? action.quantity : Number.POSITIVE_INFINITY);
    if (remaining > 0)
    {
        state.positions.set(id, remaining);

        return;
    }

    state.positions.delete(id);

    if (action.kind === "sell")
    {
        state.exitQuantity.add(id);

        if (own && state.followed)
        {
            earned.add("tricked");
        }

        if (own && state.ownRights)
        {
            earned.add("rights-round-trip");
        }
    }
    else
    {
        state.exitQuantity.delete(id);
    }

    if (own)
    {
        state.ownBuy = false;
        state.ownBuyFromZero = false;
        state.ownRights = false;
        state.followed = false;
    }
}

function suspensionStrategies(earned: Set<Milestone>, event: Feed, period: Summary,
    positions: ReadonlyMap<number, Map<string, number>>, seatId: string)
{
    const { stockKey, suspension } = event;
    if (stockKey === undefined || !suspension)
    {
        return;
    }

    const open = period.opening.find((quote) => quote.stockKey === stockKey)?.value;
    const wouldClose = period.unsuspended?.find((quote) => quote.stockKey === stockKey)?.value;
    const holders = positions.get(stockKey) ?? new Map<string, number>();
    if (holders.size === 0)
    {
        earned.add("suspend-empty");
    }

    if (open === undefined || wouldClose === undefined)
    {
        return;
    }

    if (open > 0 && wouldClose === 0)
    {
        earned.add("suspend-save");
    }

    if (open === 0 && wouldClose > 0)
    {
        earned.add("suspend-frozen-zero");
    }

    if (holders.has(seatId))
    {
        return;
    }

    const wealth = period.netWorth?.find(({ playerId }) => playerId === seatId)?.before;
    if (wealth === undefined)
    {
        return;
    }

    for (const { playerId, before } of period.netWorth ?? [])
    {
        if (!holders.has(playerId) || before === undefined
          || (suspension.targeted && !suspension.targeted.includes(playerId)))
        {
            continue;
        }

        if (wouldClose > open && before > wealth)
        {
            earned.add("suspend-richer");
        }

        if (wouldClose > open && before < wealth)
        {
            earned.add("suspend-poorer");
        }

        if (wouldClose < open && before < wealth)
        {
            earned.add("suspend-friend");
        }
    }
}

export function interactionStrategies(earned: Set<Milestone>, seatId: Action["actorPlayerId"], seats: number,
    actions: readonly Action[], periods: readonly Summary[], feed: readonly Feed[], historyStart?: number)
{
    if (historyStart !== 0)
    {
        return;
    }

    const positions = new Map<number, Map<string, number>>();
    const periodActions = byPeriod(actions);
    const suspensions = byPeriod(feed.filter(({ suspension }) => suspension));
    for (const [index, period] of periods.entries())
    {
        if (period.period !== index)
        {
            break;
        }

        const stocks = new Map<number, TradingStock>();
        const forecast = period.achievementForecasts?.find(({ playerId }) => playerId === seatId);
        const down = new Set(forecast?.down);
        for (const entry of periodActions.get(period.period) ?? [])
        {
            const { action, actorPlayerId, rightsStockKey, achievement } = entry;
            if (achievement?.roleLeaders?.includes(seatId))
            {
                earned.add("no-title-lead");
            }

            const key = "stockKey" in action ? action.stockKey : rightsStockKey;
            if (key === undefined)
            {
                continue;
            }

            const holding = positions.get(key) ?? new Map<string, number>();
            const state = stocks.get(key) ?? stockState(holding);
            const own = actorPlayerId === seatId;

            positions.set(key, holding);
            stocks.set(key, state);

            if (action.kind === "buy")
            {
                buy(earned, state, entry, own, down.has(key));

                if (own && achievement?.allInStock === key && forecast?.bankrupt.includes(key))
                {
                    earned.add("bankruptcy-all-in");
                }
            }
            else if (action.kind === "sell" || action.kind === "debenture")
            {
                sell(earned, state, entry, own);
            }
            else if (own && rightsStockKey !== undefined && state.ownBuyFromZero)
            {
                state.ownRights = true;
            }
        }

        for (const key of down)
        {
            if (positions.get(key)?.has(seatId))
            {
                earned.add("hold-declining");
            }
        }

        for (const state of stocks.values())
        {
            if (state.buys[0]?.id === seatId && seats > 1 && new Set(state.buys.map(({ id }) => id)).size === seats)
            {
                earned.add("market-leader");
            }

            if (state.positions.size === 0 && state.potentialExits.some((holders) =>
                [...holders].every((holder) => state.exitQuantity.has(holder))))
            {
                earned.add("holder-exodus");
            }
        }

        for (const event of suspensions.get(period.period) ?? [])
        {
            suspensionStrategies(earned, event, period, positions, seatId);
        }
    }
}
