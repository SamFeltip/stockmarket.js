import type { Doc as Document_ } from "../_generated/dataModel";
import type { Milestone } from "../../shared/achievement-milestones";
import { rulesForPack } from "../../shared/packs";
import { netWorth } from "../library";
import { replayTrades, settleHoldings, type Action, type Position, type Summary } from "./achievementTrades";

type Game = Document_<"games">;
type Seat = Document_<"players">;
type PortfolioEvent = Pick<Document_<"feed">, "period" | "portfolio">;
type Standing = NonNullable<Summary["netWorth"]>[number];

export function byPeriod<T extends { period: number }>(entries: readonly T[])
{
    const periods = new Map<number, T[]>();
    for (const entry of entries)
    {
        const period = periods.get(entry.period);
        if (period)
        {
            period.push(entry);
        }
        else
        {
            periods.set(entry.period, [entry]);
        }
    }

    return periods;
}

const pennies = (value: number) => Math.round(value * 100);

function topEarner(standings: readonly Standing[], previous: ReadonlyMap<string, number>,
    seatId: string, openingCash?: number)
{
    const gain = ({ playerId, value }: Standing) =>
    {
        const start = previous.get(playerId) ?? openingCash;

        return start === undefined ? null : pennies(value - start);
    };

    const own = standings.find(({ playerId }) => playerId === seatId);
    const ownGain = own && gain(own);

    return ownGain !== undefined && ownGain !== null && ownGain > 0 && standings.length > 1
      && standings.every((row) =>
      {
          const other = gain(row);

          return row.playerId === seatId || (other !== null && ownGain > other);
      });
}

export function marketMilestones(game: Pick<Game, "pack" | "currentPeriod" | "tradeHistoryStart">,
    seatId: string, actions: readonly Action[], periods: readonly Summary[], events: readonly PortfolioEvent[],
    finalWorth: number | null, live = false)
{
    const earned = new Set<Milestone>();
    const actionsByPeriod = byPeriod(actions);
    const eventsByPeriod = byPeriod(events);
    const summaries = new Map(periods.map((summary) => [summary.period, summary]));
    const positions = new Map<number, Position>();
    const openingCash = rulesForPack(game.pack).openingCash;
    let previous = new Map<string, number>();
    let completeHistory = game.tradeHistoryStart === 0;
    let passStreak = 0;
    let carriedStock = false;
    let boughtStock = false;
    let reachedMillion = false;

    function trackWorth(value: number)
    {
        const worth = pennies(value);
        if (worth === 0)
        {
            earned.add("zero-worth");
        }

        if (worth <= 100_000)
        {
            earned.add("low-worth");
        }

        if (reachedMillion && worth < 2_000_000)
        {
            earned.add("million-crash");
        }

        reachedMillion ||= worth >= 100_000_000;

        if (reachedMillion && (game.pack ?? "classic") === "classic")
        {
            earned.add("classic-million");
        }

        if (reachedMillion && earned.has("zero-worth"))
        {
            earned.add("zero-and-million");
        }
    }

    for (let period = 0; period <= game.currentPeriod; period += 1)
    {
        const trades = actionsByPeriod.get(period) ?? [];
        const startedWithCash = positions.size === 0;
        const boughtInPeriod = replayTrades(trades, positions, earned);
        const summary = summaries.get(period);
        const turns = trades.filter(({ action, rightsIssueId }) => !(action.kind === "buy" && rightsIssueId !== undefined));
        const fullTradingRecord = turns.length === 3;

        boughtStock ||= boughtInPeriod;

        for (const { portfolio } of eventsByPeriod.get(period) ?? [])
        {
            if (portfolio)
            {
                trackWorth(portfolio.before);
                trackWorth(portfolio.after);
            }
        }

        if (!summary)
        {
            // Older games can lack early summaries. A gap prevents proving a full-game holdings pattern.
            if (!live && period < game.currentPeriod)
            {
                positions.clear();
                completeHistory = false;
            }

            passStreak = 0;
            previous = new Map();
            continue;
        }

        const passed = fullTradingRecord && trades.every(({ action, rightsIssueId }) =>
            action.kind === "pass" && rightsIssueId === undefined);

        passStreak = passed ? passStreak + 1 : 0;

        if (passStreak >= 1)
        {
            earned.add("one-pass-period");
        }

        if (passStreak >= 2)
        {
            earned.add("two-pass-periods");
        }

        if (completeHistory && fullTradingRecord && startedWithCash && !boughtInPeriod)
        {
            earned.add("cash-period");
        }

        const standings = summary.netWorth ?? [];
        if (topEarner(standings, previous, seatId, period === 0 ? openingCash : undefined))
        {
            earned.add("top-earner");

            if (completeHistory && fullTradingRecord && positions.size === 0)
            {
                earned.add("cash-top-earner");
            }
        }

        const own = standings.find(({ playerId }) => playerId === seatId);
        if (own)
        {
            const cashOnly = own.cashAtClose ?? (completeHistory && fullTradingRecord && own.value > 0
              && [...positions.keys()].every((key) =>
                  (own.stockQuotes?.find(({ stockKey }) => stockKey === key)?.after
                    ?? summary.settled.find(({ stockKey }) => stockKey === key)?.value) === 0));
            if (cashOnly)
            {
                earned.add("cash-at-close");
            }

            if (own.before !== undefined)
            {
                trackWorth(own.before);
            }

            trackWorth(own.value);
        }

        if (settleHoldings(positions, summary, earned))
        {
            carriedStock = true;
        }

        previous = new Map(standings.map(({ playerId, value }) => [playerId, value]));
        completeHistory &&= fullTradingRecord;
    }

    if (finalWorth !== null)
    {
        trackWorth(finalWorth);

        if (completeHistory && boughtStock && !carriedStock)
        {
            earned.add("short-holds");
        }
    }

    return earned;
}

export function addOpponentMilestones(earned: Set<Milestone>, seats: readonly Seat[], game: Game,
    seatId: string, finalWorth: number, standings: readonly Standing[])
{
    const opponents = seats.filter(({ _id }) => _id !== seatId);
    const npcs = opponents.filter(({ controller }) => controller?.kind === "npc");
    const humans = opponents.filter(({ controller, userId }) => controller?.kind !== "npc" && userId !== undefined);
    if (npcs.length > 0 && npcs.length === opponents.length)
    {
        earned.add("npc-only");
    }

    if (humans.length > 0)
    {
        earned.add("multiplayer");
    }

    if (seats.length === 6)
    {
        earned.add("full-table");
    }

    if (npcs.length === 5)
    {
        earned.add("five-npcs");
    }

    if (humans.length === 5)
    {
        earned.add("five-humans");
    }

    if (game.tvTokenHash)
    {
        earned.add("tv-game");
    }

    const finalStandings = new Map(standings.map(({ playerId, value }) => [playerId, value]));
    for (const opponent of npcs)
    {
        const worth = finalStandings.get(opponent._id) ?? netWorth(opponent, game);
        if (opponent.controller?.kind === "npc" && pennies(finalWorth) > pennies(worth))
        {
            earned.add(`beat-${opponent.controller.personality}`);
        }
    }
}
