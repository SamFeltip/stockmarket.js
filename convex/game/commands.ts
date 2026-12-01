import * as engine from "../../../stockmarket-shared/src/engine/commands";
import { awardLiveAchievements } from "../profile";
import type { Arguments } from "../engine";
import { runEngine } from "../engine";
import type { MutationCtx as MutationContext } from "../_generated/server";
import { doubleChairAfterTrade } from "./boardroomDouble";

export async function applyTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.applyTurn>)
{
    const { game, player } = await runEngine(context, (runtime) => engine.applyTurn(runtime, ...arguments_));
    const { action } = arguments_[0];
    const doubleChair = "stockKey" in action ? await doubleChairAfterTrade(context, game._id, action.stockKey) : undefined;
    if (player.userId && action.kind !== "pass")
    {
        await awardLiveAchievements(context, game, player, doubleChair?._id === player._id);
    }

    if (doubleChair && doubleChair._id !== player._id)
    {
        await awardLiveAchievements(context, game, doubleChair, true);
    }
}

export function finishTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.finishTurn>)
{
    return runEngine(context, (runtime) => engine.finishTurn(runtime, ...arguments_));
}
