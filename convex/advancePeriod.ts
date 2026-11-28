import * as engine from "../../stockmarket-shared/src/engine/advancePeriod";
import { awardGameAchievements } from "./profile";
import type { Arguments } from "./engine";
import { runEngine } from "./engine";
import type { MutationCtx as MutationContext } from "./_generated/server";
export async function advancePeriod(context: MutationContext, ...arguments_: Arguments<typeof engine.advancePeriod>)
{
    await runEngine(context, (runtime) => engine.advancePeriod(runtime, ...arguments_));
    await awardGameAchievements(context, arguments_[0]._id);
}
