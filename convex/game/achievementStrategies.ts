import type { Doc as Document_ } from "../_generated/dataModel";
import type { Milestone } from "../../shared/achievement-milestones";
import { achievementStocks, qualifiesForTenMillion } from "../../shared/achievement-strategies";
import { sharesAvailable } from "../../shared/rules";
import { rulesForPack } from "../../shared/packs";
import { netWorth } from "../library";

type Game = Document_<"games">;
type Action = Document_<"gameActions">;
type Summary = Document_<"periodSummaries">;
type Seat = Document_<"players">;
type Event = Document_<"feed">;

const listedStocks = new Set(achievementStocks.map(({ key }) => key));

function tradableKeys(game: Pick<Game, "prices">)
{
    return game.prices.filter(({ stockKey }) => listedStocks.has(stockKey)).map(({ stockKey }) => stockKey);
}

export function positionStrategies(earned: Set<Milestone>, game: Game, actions: readonly Action[], seat: Seat,
    feed: readonly Event[])
{
    const keys = tradableKeys(game);
    const positions = new Map<number, number>();
    let exceededLimit = false;
    let ownedStock = false;
    for (const { action, achievement, rightsHeld, rightsStockKey } of actions)
    {
        if (achievement?.allInStock !== undefined)
        {
            earned.add("all-in-stock");
        }

        if (achievement?.roleLeaders?.includes(seat._id))
        {
            earned.add("no-title-lead");
        }

        if (rightsStockKey !== undefined && rightsHeld === 0)
        {
            earned.add("rights-unowned");
        }

        if (action.kind === "debenture")
        {
            positions.delete(action.stockKey);
        }
        else if (action.kind === "buy" || action.kind === "sell")
        {
            const { stockKey, quantity } = action;
            const total = (positions.get(stockKey) ?? 0) + (action.kind === "buy" ? quantity : -quantity);

            positions.set(stockKey, total);
            exceededLimit ||= total > 5000;
            ownedStock ||= action.kind === "buy";

            if (keys.length > 0 && keys.every((key) => (positions.get(key) ?? 0) > 0))
            {
                earned.add("all-stock-types");
            }

            if (total >= sharesAvailable([], stockKey, game.pack))
            {
                earned.add("corner-stock");
            }
        }
    }

    if (feed.some(({ rightsDeclined }) => rightsDeclined))
    {
        earned.add("rights-decline");
    }

    if (game.status === "finished" && game.tradeHistoryStart === 0 && ownedStock && !exceededLimit
      && hasAllTurns(actions, game.currentPeriod))
    {
        earned.add("small-positions");
    }
}

function isPass({ action, rightsIssueId }: Action)
{
    return action.kind === "pass" && rightsIssueId === undefined;
}

function hasAllTurns(actions: readonly Action[], currentPeriod: number)
{
    const turns = Array.from({ length: currentPeriod + 1 }, () => 0);
    for (const { period, action, rightsIssueId } of actions)
    {
        if (!(action.kind === "buy" && rightsIssueId !== undefined))
        {
            turns[period] += 1;
        }
    }

    return turns.every((count) => count === 3);
}

function priceExtremes(earned: Set<Milestone>, keys: number[], periods: readonly Summary[],
    actions: readonly Action[], seat: Seat)
{
    if (keys.length === 0 || periods.length === 0)
    {
        return;
    }

    const extrema = keys.map((key) =>
    {
        const quotes = periods.flatMap(({ opening, netWorth: standings }) =>
        {
            const price = standings?.find(({ playerId }) => playerId === seat._id)?.stockQuotes
                ?.find(({ stockKey }) => stockKey === key)?.before
                ?? opening.find(({ stockKey }) => stockKey === key)?.value;

            return price !== undefined && price > 0 ? [price] : [];
        });

        return { key, min: Math.min(...quotes), max: Math.max(...quotes) };
    });
    const ordinary = actions.filter(({ rightsIssueId }) => rightsIssueId === undefined);
    if (extrema.every(({ key, min }) => ordinary.some(({ action, unitPrice }) =>
        action.kind === "buy" && action.stockKey === key && unitPrice === min)))
    {
        earned.add("all-lows");
    }

    if (extrema.every(({ key, max }) => ordinary.some(({ action, unitPrice }) =>
        action.kind === "sell" && action.stockKey === key && unitPrice === max)))
    {
        earned.add("all-highs");
    }
}

export function finishingStrategies(earned: Set<Milestone>, game: Game, seat: Seat, actions: readonly Action[],
    periods: readonly Summary[], seats: readonly Seat[], finalWorth: number, rank: number | null)
{
    const final = periods.find(({ period }) => period === game.currentPeriod);
    const penultimate = periods.find(({ period }) => period === game.currentPeriod - 1)?.netWorth ?? [];
    const ownPenultimate = penultimate.find(({ playerId }) => playerId === seat._id)?.value;
    if (rank !== 1 && ownPenultimate !== undefined && penultimate.length > 1
      && penultimate.every(({ playerId, value }) => playerId === seat._id || ownPenultimate > value))
    {
        earned.add("late-lead-lost");
    }

    if ((game.pack ?? "classic") === "classic" && finalWorth >= 5_000_000)
    {
        earned.add("classic-five-million");
    }

    if (qualifiesForTenMillion(game.pack, finalWorth))
    {
        earned.add("classic-ten-million");
    }

    const lastBargains = actions.filter(({ period }) => period === game.currentPeriod);
    if (rank === 1)
    {
        const rivalWorth = seats.filter(({ _id }) => _id !== seat._id).map((rival) =>
            final?.netWorth?.find(({ playerId }) => playerId === rival._id)?.value ?? netWorth(rival, game));
        if (Math.round((finalWorth - Math.max(...rivalWorth)) * 100) === 100_000)
        {
            earned.add("win-by-thousand");
        }

        if (lastBargains.length === 3 && lastBargains.every((entry) => isPass(entry)))
        {
            earned.add("coasting");
        }

        const traded = new Set(actions.flatMap(({ action }) => "stockKey" in action ? [action.stockKey] : []));
        if (game.tradeHistoryStart === 0 && traded.size === 1 && hasAllTurns(actions, game.currentPeriod))
        {
            const [key] = traded;

            earned.add(`win-stock-${key}`);
        }
    }

    if (game.tradeHistoryStart === 0 && hasAllTurns(actions, game.currentPeriod) && actions.every((entry) =>
        isPass(entry) || (entry.achievement?.maxed === true && (entry.action.kind === "buy" || entry.action.kind === "sell"))))
    {
        earned.add("only-max");
    }

    if (periods.length === game.currentPeriod + 1)
    {
        let last = rulesForPack(game.pack).openingCash;
        let rose = true;
        let fell = true;
        for (const period of periods)
        {
            const worth = period.netWorth?.find(({ playerId }) => playerId === seat._id)?.value;

            rose &&= worth !== undefined && Math.round((worth - last) * 100) > 0;
            fell &&= worth !== undefined && (Math.round((worth - last) * 100) < 0
              || (Math.round(last * 100) <= 0 && Math.round(worth * 100) <= 0));
            last = worth ?? last;
        }

        if (rose)
        {
            earned.add("always-up");
        }

        if (fell)
        {
            earned.add("always-down");
        }

        priceExtremes(earned, tradableKeys(game), periods, actions, seat);
    }
}
