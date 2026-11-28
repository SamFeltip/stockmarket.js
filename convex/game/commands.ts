import * as engine from "../../../stockmarket-shared/src/engine/commands";
import { awardGameAchievements } from "../profile";
import type { Arguments } from "../engine";
import { runEngine } from "../engine";
import type { MutationCtx as MutationContext } from "../_generated/server";
export async function applyTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.applyTurn>)
{
    await runEngine(context, (runtime) => engine.applyTurn(runtime, ...arguments_));
    const player = await context.db.get(arguments_[0].playerId);
    if (player?.userId && arguments_[0].action.kind !== "pass")
    {
        await awardGameAchievements(context, player.gameId, player._id);
    }
}

export function finishTurn(context: MutationContext, ...arguments_: Arguments<typeof engine.finishTurn>)
{
    return runEngine(context, (runtime) => engine.finishTurn(runtime, ...arguments_));
}
