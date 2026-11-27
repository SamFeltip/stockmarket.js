import { useId, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, usePlotArea, useXAxisScale, useYAxisScale, XAxis, YAxis, ZIndexLayer } from "recharts";
import { PortfolioRoundTable } from "./PortfolioRoundTable";
import { PeriodBands } from "./PeriodBands";
import { changeLabel, netWorthLabel, portfolioHistory, seriesKey, type PortfolioMarker } from "./portfolio-history";
import type { Board, Player } from "./display-types";

const axisMoney = new Intl.NumberFormat("en-GB", {
    style: "currency", currency: "GBP", notation: "compact", maximumFractionDigits: 1,
});
const margin = { top: 22, right: 100, bottom: 4, left: 0 };
const markerColours = { buy: "#198754", sell: "#c5283d", card: "#886111" };
const lineColour = (id: string, selectedId: string | null) => selectedId === id ? "#176dc1" : "#727b82";

type History = ReturnType<typeof portfolioHistory>;
interface EventTooltip { player: Player; marker: PortfolioMarker }

function PortfolioAnnotations({ players, selectedId, history, onTooltip }: {
    players: Player[]; selectedId: string | null; history: History; onTooltip: (tooltip: EventTooltip | null) => void;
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
    const labels = players.flatMap((player) =>
    {
        const y = scaleY(player.netWorth);

        return y === undefined ? [] : [{ player, y }];
    }).sort((a, b) => a.y - b.y);
    let nextY = plot.y + spacing / 2;
    const playersById = new Map<string, Player>(players.map((player) => [player._id, player]));
    const markers = [...history.markers.filter((marker) => marker.playerId !== selectedId),
        ...history.markers.filter((marker) => marker.playerId === selectedId)];

    return (
        <ZIndexLayer zIndex={700}>
            <defs>
                <clipPath id={avatarClip} clipPathUnits="objectBoundingBox">
                    <circle cx={0.5} cy={0.5} r={0.5} />
                </clipPath>
            </defs>
            {markers.map((marker) =>
            {
                const player = playersById.get(marker.playerId);
                const x = scaleX(marker.position);
                const y = scaleY(marker.value);
                if (!player || x === undefined || y === undefined)
                {
                    return null;
                }

                const details = { player, marker };
                const top = marker.side === "sell" ? y + 2 : y - 17;

                return (
                    <g
                        key={marker.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${player.name}, round ${marker.round}, ${marker.label}`}
                        className="portfolio-trade-marker"
                        onFocus={() => onTooltip(details)}
                        onBlur={() => onTooltip(null)}
                        onPointerEnter={(event) =>
                        {
                            if (event.pointerType === "mouse")
                            {
                                onTooltip(details);
                            }
                        }}
                        onPointerLeave={(event) =>
                        {
                            if (event.pointerType === "mouse")
                            {
                                onTooltip(null);
                            }
                        }}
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
                        <rect x={x - 9} y={top - 3} width={18} height={21} fill="transparent" />
                        <image href={marker.imageRoot} x={x - 7.5} y={top} width={15} height={15} />
                        <rect
                            data-trade-side={marker.side}
                            x={x - 7}
                            y={top + 0.5}
                            width={14}
                            height={14}
                            rx={2}
                            fill="none"
                            stroke={markerColours[marker.side]}
                        />
                    </g>
                );
            })}
            {labels.map(({ player, y }, index) =>
            {
                const latestY = plot.y + plot.height - (labels.length - index - 0.5) * spacing;
                const labelY = Math.max(nextY, Math.min(y, latestY));

                nextY = labelY + spacing;
                const colour = lineColour(player._id, selectedId);

                return (
                    <g key={player._id} fill={colour} pointerEvents="none">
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
                    </g>
                );
            })}
        </ZIndexLayer>
    );
}

export function PortfolioHistoryChart({ board, players, selectedId }: {
    board: Board; players: Player[]; selectedId: string | null;
})
{
    const history = useMemo(() => portfolioHistory(board), [board]);
    const { rows, boundaries, lastRound, complete } = history;
    const [width, setWidth] = useState(0);
    const [tooltip, setTooltip] = useState<EventTooltip | null>(null);
    const { bargain, change } = tooltip?.marker ?? {};
    const timing = bargain === undefined ? "" : ` · Bargain ${bargain}`;
    const intervals = Math.min(lastRound, Math.max(2, Math.floor((width - margin.right - 48) / 34)));
    const ticks = Array.from({ length: intervals + 1 }, (_, index) => Math.round(index * lastRound / intervals));
    const lines = [...players.filter((player) => player._id !== selectedId),
        ...players.filter((player) => player._id === selectedId)];

    return (
        <>
            {!complete && <p className="results-history-note">Some earlier round totals are unavailable.</p>}
            <div
                className="results-chart"
                role="group"
                aria-label="Player net worth by round"
                onPointerDown={(event) =>
                {
                    if (event.target instanceof Element && !event.target.closest(".portfolio-trade-marker"))
                    {
                        setTooltip(null);
                    }
                }}
            >
                <ResponsiveContainer width="100%" height="100%" minWidth={0} onResize={setWidth}>
                    <LineChart data={rows} margin={margin} accessibilityLayer={false}>
                        <PeriodBands rounds={lastRound} />
                        <CartesianGrid strokeDasharray="2 3" vertical={false} stroke="#b8c1b7" />
                        <XAxis
                            dataKey="round"
                            type="number"
                            domain={[0, lastRound]}
                            ticks={ticks}
                            interval={0}
                            tickFormatter={(round: number) => round === 0 ? "Start" : String(round)}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10 }}
                            label={{ value: "Round", position: "insideBottom", fontSize: 11 }}
                            height={39}
                        />
                        <YAxis
                            width={48}
                            domain={["auto", "auto"]}
                            padding={{ top: 24, bottom: 24 }}
                            tickFormatter={(value: number) => axisMoney.format(value)}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10 }}
                        />
                        {lines.map((player) => (
                            <Line
                                key={player._id}
                                type="linear"
                                dataKey={seriesKey(player)}
                                name={player.name}
                                stroke={lineColour(player._id, selectedId)}
                                strokeWidth={player._id === selectedId ? 3 : 1.5}
                                dot={({ cx, cy, index }) =>
                                {
                                    const row = rows[index];
                                    const boundary = row && row === boundaries[row.round];

                                    return boundary && cx !== undefined && cy !== undefined
                                        ? <circle cx={cx} cy={cy} r={2} fill={lineColour(player._id, selectedId)} />
                                        : null;
                                }}
                                activeDot={false}
                                isAnimationActive={false}
                            />
                        ))}
                        <PortfolioAnnotations
                            players={players}
                            selectedId={selectedId}
                            history={history}
                            onTooltip={setTooltip}
                        />
                    </LineChart>
                </ResponsiveContainer>
                {tooltip && (
                    <div className="portfolio-trade-tooltip" role="status" aria-live="polite">
                        <strong>{`${tooltip.player.name} · Round ${tooltip.marker.round}${timing}`}</strong>
                        <div className="portfolio-tooltip-action">
                            <img src={tooltip.marker.imageRoot} alt="" />
                            {tooltip.marker.label}
                        </div>
                        {tooltip.marker.detail && <div>{tooltip.marker.detail}</div>}
                        <div>{`Net worth ${netWorthLabel(tooltip.marker.value)}`}</div>
                        {change ? <div>{`Net worth change ${changeLabel(change)}`}</div> : null}
                    </div>
                )}
            </div>
            <PortfolioRoundTable boundaries={boundaries} players={players} />
        </>
    );
}
