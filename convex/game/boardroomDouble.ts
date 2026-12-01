import type { Doc as Document_, Id } from "../_generated/dataModel";
import type { QueryCtx as QueryContext } from "../_generated/server";
import { companyRoles, companyRoleThresholds, roleQualification } from "../../shared/company-roles";
import { members } from "../library";

function chairman(seats: Document_<"players">[], stockKey: number)
{
    return companyRoles(seats, stockKey).find(({ role }) => role === "chairman")?.playerId;
}

function chairsTwoCompanies(seats: Document_<"players">[], seat: Document_<"players">)
{
    const eligible = seat.holdings.filter(({ quantity }) => quantity >= companyRoleThresholds.chairman);

    return eligible.length >= 2
      && eligible.filter(({ stockKey }) => chairman(seats, stockKey) === seat._id).length >= 2;
}

export async function doubleChairAfterTrade(context: QueryContext, gameId: Id<"games">, stockKey: number)
{
    const seats = await members(context, gameId);
    const chairId = chairman(seats, stockKey);
    const seat = seats.find(({ _id }) => _id === chairId);

    return seat?.userId && chairsTwoCompanies(seats, seat) ? seat : undefined;
}

export function boardroomDoubles(seats: Document_<"players">[], actions?: Document_<"gameActions">[])
{
    const seatOrder = new Map(seats.map((seat, index) => [seat._id, seat.seatOrder ?? index]));

    seats = seats.toSorted((a, b) => seatOrder.get(a._id)! - seatOrder.get(b._id)!);
    const earned = new Set<Id<"players">>(
        seats.filter((seat) => chairsTwoCompanies(seats, seat)).map(({ _id }) => _id));
    if (!actions)
    {
        return earned;
    }

    const replay: Document_<"players">[] = seats.map((seat) => ({ ...seat, holdings: [], chairmanSince: [] }));
    const byId = new Map(replay.map((seat) => [seat._id, seat]));
    // The game/period/turn index is chronological, including Rights Issue purchases within each turn.
    for (const [order, { action, actorPlayerId }] of actions.entries())
    {
        const seat = byId.get(actorPlayerId);
        if (!seat || !("stockKey" in action))
        {
            continue;
        }

        const { stockKey } = action;
        const before = seat.holdings.find((holding) => holding.stockKey === stockKey)?.quantity ?? 0;
        const quantity = action.kind === "debenture" ? 0
            : before + (action.kind === "buy" ? action.quantity : -action.quantity);

        seat.chairmanSince = roleQualification(seat, stockKey, quantity, order).chairmanSince;
        seat.holdings = seat.holdings.filter((holding) => holding.stockKey !== stockKey).concat({ stockKey, quantity });
        const chairId = chairman(replay, stockKey);
        const chair = replay.find(({ _id }) => _id === chairId);
        if (chair && !earned.has(chair._id) && chairsTwoCompanies(replay, chair))
        {
            earned.add(chair._id);
        }
    }

    return earned;
}
