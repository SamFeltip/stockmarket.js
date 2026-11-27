import type { Player } from "../types";
export function NpcIdentity({
    player,
    showTagline = false,
}: {
    player: Pick<Player, "kind" | "tagline">;
    showTagline?: boolean;
})
{
    return player.kind === "npc" ? (
        <div className="npc-identity">
            <p className="badge bg-dark text-white">NPC</p>
            {showTagline && <p className="small">{player.tagline}</p>}
        </div>
    ) : null;
}
