import { useMemo, useState } from "react";
import { CartesianGrid, Curve, Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis, ZIndexLayer } from "recharts";
import { PortfolioActivityTooltip, type PortfolioActivity } from "./PortfolioActivityTooltip";
import { PortfolioAnnotations } from "./PortfolioAnnotations";
import { PortfolioRoundTable } from "./PortfolioRoundTable";
import { PeriodBands } from "./PeriodBands";
import { portfolioHistory, portfolioLineColour, seriesKey } from "./portfolio-history";
import { useMediaQuery } from "./use-wide-round-overview";
import type { Board, Player } from "./display-types";

const axisMoney = new Intl.NumberFormat("en-GB", {
    style: "currency", currency: "GBP", notation: "compact", maximumFractionDigits: 1,
});
const wideMargin = { top: 22, right: 100, bottom: 4, left: 0 };
const narrowMargin = { ...wideMargin, right: 32 };
const liveMargin = { ...wideMargin, right: 12 };

export function PortfolioHistoryChart({ board, players, selectedId, onSelectPlayer }: {
    board: Board; players: Player[]; selectedId: string | null; onSelectPlayer?: (id: string) => void;
})
{
    const live = board.game.status !== "finished";
    const showPlayerNames = useMediaQuery("(min-width: 700px)");
    const shortLandscape = useMediaQuery("(orientation: landscape) and (min-width: 550px) and (max-height: 500px)");
    const compact = !live && shortLandscape;
    const standardMargin = live ? liveMargin : (showPlayerNames ? wideMargin : narrowMargin);
    const margin = compact ? { ...standardMargin, top: 14, bottom: 0 } : standardMargin;
    const history = useMemo(() => portfolioHistory(board), [board]);
    const { rows, boundaries, axisRounds, complete } = history;
    const [{ width, height }, setChartSize] = useState({ width: 0, height: 0 });
    const yPadding = Math.min(compact ? 14 : 24, height / 10);
    const [activity, setTooltip] = useState<PortfolioActivity | null>(null);
    const tooltip = activity?.player._id === selectedId ? activity : null;
    const selected = players.find((player) => player._id === selectedId);
    const markers = history.markers.filter((marker) => marker.playerId === selectedId);
    const intervals = Math.min(axisRounds, Math.max(2, Math.floor((width - margin.right - 48) / 34)));
    const ticks = Array.from({ length: intervals + 1 }, (_, index) => Math.round(index * axisRounds / intervals));
    const lines = [...players.filter((player) => player._id !== selectedId),
        ...players.filter((player) => player._id === selectedId)];

    return (
        <>
            {!complete && <p className="results-history-note">Some earlier round totals are unavailable.</p>}
            <div
                className="results-chart"
                role="group"
                aria-label="Player net worth by round"
                onPointerMove={(event) =>
                {
                    if (tooltip && event.pointerType === "mouse")
                    {
                        setTooltip(null);
                    }
                }}
                onPointerDown={(event) =>
                {
                    if (event.target instanceof Element && !event.target.closest(".portfolio-trade-marker"))
                    {
                        setTooltip(null);
                    }
                }}
            >
                <ResponsiveContainer
                    width="100%"
                    height="100%"
                    minWidth={0}
                    onResize={(width, height) => setChartSize({ width, height })}
                >
                    <LineChart data={rows} margin={margin} accessibilityLayer={false}>
                        <PeriodBands rounds={axisRounds} />
                        <CartesianGrid strokeDasharray="2 3" vertical={false} stroke="#b8c1b7" />
                        {boundaries.slice(1).map(({ round }) => (
                            <ReferenceLine key={round} x={round} stroke="#929e91" strokeDasharray="4 4" zIndex={0} />
                        ))}
                        <XAxis
                            dataKey="round"
                            type="number"
                            domain={[0, axisRounds]}
                            ticks={ticks}
                            interval={0}
                            tickFormatter={(round: number) => round === 0 ? "Start" : String(round)}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10 }}
                            label={compact ? undefined : { value: "Round", position: "insideBottom", fontSize: 11 }}
                            height={compact ? 22 : 39}
                        />
                        <YAxis
                            width={48}
                            domain={["auto", "auto"]}
                            padding={{ top: yPadding, bottom: yPadding }}
                            tickFormatter={(value: number) => axisMoney.format(value)}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10 }}
                        />
                        {lines.map((player) =>
                        {
                            const colour = portfolioLineColour(player._id, selectedId);
                            const selectLine = () => onSelectPlayer?.(player._id);

                            return (
                                <Line
                                    key={player._id}
                                    type="linear"
                                    dataKey={seriesKey(player)}
                                    name={player.name}
                                    stroke={colour}
                                    strokeWidth={player._id === selectedId ? 3 : 1.5}
                                    shape={onSelectPlayer ? (properties) => (
                                        <>
                                            <ZIndexLayer zIndex={350}>
                                                <Curve
                                                    {...properties}
                                                    pathRef={undefined}
                                                    className="portfolio-line-hit"
                                                    aria-hidden="true"
                                                    stroke="transparent"
                                                    strokeWidth={10}
                                                    pointerEvents="stroke"
                                                    onClick={selectLine}
                                                />
                                            </ZIndexLayer>
                                            <Curve
                                                {...properties}
                                                data-player-id={player._id}
                                                pointerEvents="stroke"
                                                onClick={selectLine}
                                            />
                                        </>
                                    ) : undefined}
                                    dot={({ cx, cy, index }) =>
                                    {
                                        const row = rows[index];
                                        const boundary = row && row === boundaries[row.round];

                                        const liveEndpoint = live && index === rows.length - 1;

                                        return (boundary || liveEndpoint) && cx !== undefined && cy !== undefined
                                            ? <circle cx={cx} cy={cy} r={2} fill={colour} pointerEvents="none" />
                                            : null;
                                    }}
                                    activeDot={false}
                                    isAnimationActive={false}
                                />
                            );
                        })}
                        <PortfolioActivityTooltip
                            activity={tooltip}
                            selected={selected}
                            rows={rows}
                            markers={markers}
                            height={height}
                        />
                        <PortfolioAnnotations
                            players={players}
                            selectedId={selectedId}
                            markers={markers}
                            showPlayerNames={showPlayerNames}
                            onTooltip={setTooltip}
                            onSelectPlayer={onSelectPlayer}
                        />
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <PortfolioRoundTable boundaries={boundaries} players={players} />
        </>
    );
}
