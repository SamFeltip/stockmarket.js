import { useId } from "react";
import { usePlotArea, useXAxisScale, useYAxisScale, ZIndexLayer } from "recharts";
import type { PortfolioActivity } from "./PortfolioActivityTooltip";
import { portfolioLineColour, type PortfolioMarker } from "./portfolio-history";
import type { Player } from "./display-types";

const markerColours = {
    buy: "var(--panel-success, #198754)",
    sell: "var(--panel-danger, #c5283d)",
    card: "var(--panel-focus, #886111)",
};

export function PortfolioAnnotations({ players, selectedId, markers, showPlayerNames, onTooltip, onSelectPlayer }: {
    players: Player[]; selectedId: string | null; markers: PortfolioMarker[];
    showPlayerNames: boolean;
    onTooltip: (tooltip: PortfolioActivity | null) => void; onSelectPlayer?: (id: string) => void;
})
{
    const avatarClip = useId();
    const plot = usePlotArea();
    const scaleX = useXAxisScale();
    const scaleY = useYAxisScale();
    if (!plot || !scaleX || !scaleY)
    {
        return null;
    }

    const end = plot.x + plot.width;
    const spacing = Math.min(15, plot.height / Math.max(players.length, 1));
    const labels = (onSelectPlayer ? players : []).flatMap((player) =>
    {
        const y = scaleY(player.netWorth);

        return y === undefined ? [] : [{ player, y }];
    }).sort((a, b) => a.y - b.y);
    let nextY = plot.y + spacing / 2;
    const player = players.find((item) => item._id === selectedId);

    return (
        <ZIndexLayer zIndex={700}>
            <defs>
                <clipPath id={avatarClip} clipPathUnits="objectBoundingBox">
                    <circle cx={0.5} cy={0.5} r={0.5} />
                </clipPath>
            </defs>
            {markers.map((marker) =>
            {
                const x = scaleX(marker.position);
                const y = scaleY(marker.value);
                if (!player || x === undefined || y === undefined)
                {
                    return null;
                }

                const details = { player, marker };
                const top = marker.side === "sell" ? y + 2 : y - 21;

                return (
                    <g
                        key={marker.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${player.name}, round ${marker.round}, ${marker.label}`}
                        className="portfolio-trade-marker"
                        onFocus={() => onTooltip(details)}
                        onBlur={() => onTooltip(null)}
                        onClick={() => onTooltip(details)}
                        onKeyDown={(event) =>
                        {
                            if (event.key === "Enter" || event.key === " ")
                            {
                                event.preventDefault();
                                onTooltip(details);
                            }
                            else if (event.key === "Escape")
                            {
                                onTooltip(null);
                                event.stopPropagation();
                            }
                        }}
                    >
                        <rect x={x - 11} y={top - 3} width={22} height={25} fill="transparent" />
                        <rect
                            data-trade-side={marker.side}
                            x={x - 9}
                            y={top + 0.5}
                            width={18}
                            height={18}
                            rx={2}
                            fill="var(--panel-bg, white)"
                            stroke={markerColours[marker.side]}
                        />
                        <image href={marker.imageRoot} x={x - 8} y={top + 1.5} width={16} height={16} />
                    </g>
                );
            })}
            {labels.map(({ player, y }, index) =>
            {
                const latestY = plot.y + plot.height - (labels.length - index - 0.5) * spacing;
                const labelY = Math.max(nextY, Math.min(y, latestY));

                nextY = labelY + spacing;
                const colour = portfolioLineColour(player._id, selectedId);

                return (
                    <g
                        key={player._id}
                        fill={colour}
                        role="button"
                        tabIndex={0}
                        className="portfolio-player-label"
                        aria-label={`Select ${player.name}`}
                        aria-pressed={player._id === selectedId}
                        onClick={() => onSelectPlayer?.(player._id)}
                        onKeyDown={(event) =>
                        {
                            if (event.key === "Enter" || event.key === " ")
                            {
                                event.preventDefault();
                                onSelectPlayer?.(player._id);
                            }
                        }}
                    >
                        <rect
                            className="portfolio-player-label-hit"
                            x={end + 8}
                            y={labelY - spacing / 2}
                            width={showPlayerNames ? 90 : 20}
                            height={spacing}
                            rx={2}
                            fill="transparent"
                        />
                        <path d={`M${end + 1} ${y}L${end + 8} ${labelY}`} stroke={colour} />
                        <image
                            href={player.profileRoot}
                            x={end + 11}
                            y={labelY - 7}
                            width={14}
                            height={14}
                            className="portfolio-end-avatar"
                            clipPath={`url(#${avatarClip})`}
                            preserveAspectRatio="xMidYMid slice"
                        />
                        {showPlayerNames ? (
                            <text
                                x={end + 29}
                                y={labelY}
                                dominantBaseline="central"
                                fontSize={11}
                                fontWeight={player._id === selectedId ? 700 : 500}
                            >
                                <title>{player.name}</title>
                                {player.name.length > 11 ? `${player.name.slice(0, 10)}…` : player.name}
                            </text>
                        ) : null}
                    </g>
                );
            })}
        </ZIndexLayer>
    );
}
