import { useEffect, useRef } from "react";
import { bootstrapTooltip } from "../bootstrap";
import { minimumPlayers } from "../../shared/rules";

const launchHint = `minimum ${minimumPlayers} players required`;

export function LaunchGameButton({
    disabled,
    onLaunch,
}: {
    disabled: boolean;
    onLaunch: () => void;
})
{
    const target = useRef<HTMLSpanElement>(null);

    useEffect(() =>
    {
        if (!target.current)
        {
            return;
        }

        const tooltip = bootstrapTooltip(target.current, launchHint);

        return () =>
        {
            tooltip?.dispose();
        };
    }, []);

    return (
        <span
            ref={target}
            className="launch-game-tooltip"
            role={disabled ? "button" : undefined}
            tabIndex={disabled ? 0 : undefined}
            aria-label={disabled ? `Launch Game: ${launchHint}` : undefined}
            aria-disabled={disabled}
            data-bs-toggle="tooltip"
            data-bs-custom-class="launch-game-help"
            data-bs-title={launchHint}
        >
            <button
                type="button"
                className="btn btn-primary w-100"
                disabled={disabled}
                onClick={onLaunch}
            >
                Launch Game
            </button>
        </span>
    );
}
