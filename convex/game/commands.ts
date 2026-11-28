import * as engine from "../../../stockmarket-shared/src/engine/commands";
import { awardLiveAchievements, awardSingleAchievement } from "../profile";
import type { Arguments } from "../engine";
import { runEngine } from "../engine";
import type { MutationCtx as MutationContext } from "../_generated/server";
export async function applyTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.applyTurn>)
{
    const { game, player, cashOnly } = await runEngine(context, (runtime) => engine.applyTurn(runtime, ...arguments_));
    if (player.userId && arguments_[0].action.kind === "pass" && cashOnly)
    {
        await awardSingleAchievement(context, game._id, player.userId, "all-in-cash");
    }

    if (player.userId && arguments_[0].action.kind !== "pass")
    {
        await awardLiveAchievements(context, game, player);
    }
}

export function finishTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.finishTurn>)
{
    return runEngine(context, (runtime) => engine.finishTurn(runtime, ...arguments_));
}
