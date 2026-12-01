import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, usePlotArea, XAxis, YAxis, ZIndexLayer } from "recharts";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { chartDateAxis, chartRoundCount, chartSeries } from "./price-history";
import type { ChartPoint, ChartTrade } from "./price-history";
import type { Board, Stock } from "./display-types";
import { periodLabel, tooltipLabel, tradeLabel, tradeMarkerLayout, TradeStack } from "./TradeMarkers";
import { chartTooltipStyle } from "./chart-tooltip";
import { PeriodBands } from "./PeriodBands";
import { presentationForPack } from "./pack-presentation";

const chartMargin = { top: 8, right: 12, bottom: 0, left: 0 };
const dateChartMargin = { ...chartMargin, right: 38 };
const priceAxisWidth = 48;
const emptyTrades: ChartTrade[] = [];
const priceLabel = (value: number) => `£${value.toFixed(2)}`;

interface TouchSelection { point: ChartPoint; left: number }
interface StockTouchSelection { stockKey: number; selection: TouchSelection | null }

function ChartTouchArea({ data, rounds, onSelect }: {
    data: ChartPoint[]; rounds: number; onSelect: (selection: TouchSelection) => void;
})
{
    const plot = usePlotArea();
    if (!plot)
    {
        return null;
    }

    const { x, width } = plot;

    function select(event: ReactPointerEvent<SVGRectElement>)
    {
        const bounds = event.currentTarget.getBoundingClientRect();
        const round = (event.clientX - bounds.left) / bounds.width * rounds;
        let closest: ChartPoint | undefined;
        let distance = Infinity;
        for (const point of data)
        {
            const delta = Math.abs(point.round - round);
            if (point.value !== null && delta < distance)
            {
                closest = point;
                distance = delta;
            }
        }

        if (closest)
        {
            onSelect({ point: closest, left: x + width * closest.round / rounds });
        }
    }

    return (
        <ZIndexLayer zIndex={1000}>
            <rect
                {...plot}
                fill="transparent"
                data-chart-touch-area=""
                aria-hidden="true"
                onPointerDown={(event) =>
                {
                    if (event.pointerType !== "mouse")
                    {
                        event.preventDefault();
                        event.currentTarget.setPointerCapture(event.pointerId);
                        select(event);
                    }
                }}
                onPointerMove={(event) =>
                {
                    if (event.currentTarget.hasPointerCapture(event.pointerId))
                    {
                        select(event);
                    }
                }}
            />
        </ZIndexLayer>
    );
}

export default function StockPriceChart({ game, stock, trades = emptyTrades, comparisonStocks }: {
    game: Board["game"]; stock: Stock; trades?: ChartTrade[]; comparisonStocks?: Stock[];
})
{
    const chart = useRef<HTMLDivElement>(null);
    const [chartSize, setChartSize] = useState({ width: 0, height: 0 });
    const [touchState, setTouchState] = useState<StockTouchSelection>();
    const touch = touchState?.stockKey === stock.key ? touchState.selection : undefined;
    const comparisonSeries = useMemo(() => comparisonStocks?.filter((item) => item.display)
        .map((item) => chartSeries(game, item.key, trades)), [game, comparisonStocks, trades]);
    const data = useMemo(() => chartSeries(game, stock.key, trades), [game, stock.key, trades]);
    const known = data.filter((point) => point.value !== null);
    const hasOnePrice = known.filter((point) => !point.trades).length === 1;
    const { priceDots: showPriceDots } = presentationForPack(game.pack).chart;
    const roundCount = chartRoundCount(game);
    const tickStep = Math.max(1, Math.ceil(roundCount / 10));
    const ticks = Array.from({ length: Math.ceil(roundCount / tickStep) + 1 }, (_, index) =>
        Math.min(index * tickStep, roundCount));
    const dateAxis = chartDateAxis(game, roundCount, chartSize.width - priceAxisWidth - dateChartMargin.right);
    const margin = dateAxis ? dateChartMargin : chartMargin;
    const plotWidth = chartSize.width - priceAxisWidth - margin.right;
    const markers = tradeMarkerLayout(data, plotWidth, chartSize.height, roundCount);
    const padding = { ...markers.padding };
    for (const series of comparisonSeries ?? [])
    {
        const layout = tradeMarkerLayout(series, plotWidth, chartSize.height, roundCount);

        padding.top = Math.max(padding.top, layout.padding.top);
        padding.bottom = Math.max(padding.bottom, layout.padding.bottom);
    }

    const tooltipStyle = chartTooltipStyle(chartSize.height);

    useEffect(() =>
    {
        function dismiss(event: PointerEvent)
        {
            if (event.target instanceof Node && !chart.current?.contains(event.target))
            {
                setTouchState((current) => current?.selection ? { ...current, selection: null } : current);
            }
        }

        document.addEventListener("pointerdown", dismiss, true);

        return () => document.removeEventListener("pointerdown", dismiss, true);
    }, []);

    return (
        <>
            <div
                ref={chart}
                className="stock-price-chart"
                aria-label={`${stock.name} price per share by period`}
                style={{ position: "relative", touchAction: "pan-y" }}
                onFocus={() => setTouchState(undefined)}
                onPointerMove={(event) =>
                {
                    if (event.pointerType === "mouse" && touch !== undefined)
                    {
                        setTouchState(undefined);
                    }
                }}
            >
                <ResponsiveContainer
                    width="100%"
                    height="100%"
                    minWidth={0}
                    onResize={(width, height) => setChartSize({ width, height })}
                >
                    <LineChart data={data} margin={margin}>
                        <PeriodBands rounds={roundCount} />
                        <CartesianGrid strokeDasharray="2 3" vertical={false} stroke="var(--panel-border, #b8c1b7)" />
                        <XAxis
                            dataKey="round"
                            type="number"
                            domain={[0, roundCount]}
                            ticks={dateAxis?.ticks ?? ticks}
                            interval={0}
                            tickFormatter={dateAxis?.format ?? ((round: number) => round === 0 ? "Start" : String(round))}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fontSize: 10, fill: "var(--panel-muted, #666)" }}
                        />
                        <YAxis
                            domain={[0, "auto"]}
                            tickFormatter={priceLabel}
                            tickLine={false}
                            axisLine={false}
                            width={priceAxisWidth}
                            padding={padding}
                            tick={{ fontSize: 10, fill: "var(--panel-muted, #666)" }}
                        />
                        <Tooltip
                            active={touch === undefined ? undefined : false}
                            isAnimationActive={false}
                            contentStyle={tooltipStyle}
                            wrapperStyle={{ pointerEvents: "auto" }}
                            labelFormatter={(label) =>
                            {
                                const round = Number(label);

                                return tooltipLabel(round, data.find((point) => point.round === round));
                            }}
                            formatter={(value) => [priceLabel(Number(value)), "Share price"]}
                        />
                        <Line
                            type="linear"
                            dataKey="value"
                            stroke="#56a8f5"
                            strokeWidth={2}
                            dot={({ cx, cy, index }) =>
                            {
                                const point = data[index];
                                if (point?.value === null || cx === undefined || cy === undefined)
                                {
                                    return null;
                                }

                                if (point?.trades)
                                {
                                    return <TradeStack trades={point.trades} x={cx} y={cy} layout={markers} />;
                                }

                                return showPriceDots
                                    ? <circle cx={cx} cy={cy} r={hasOnePrice ? 4 : 2} fill="#56a8f5" /> : null;
                            }}
                            activeDot={showPriceDots && touch === undefined ? { r: 5 } : false}
                            connectNulls={false}
                            isAnimationActive={false}
                        />
                        {touch && <ReferenceLine x={touch.point.round} stroke="var(--panel-control-border, #70845b)" />}
                        <ChartTouchArea
                            data={data}
                            rounds={roundCount}
                            onSelect={(selection) => setTouchState({ stockKey: stock.key, selection })}
                        />
                    </LineChart>
                </ResponsiveContainer>
                {touch && touch.point.value !== null && (
                    <div
                        className="stock-chart-touch-tooltip"
                        role="status"
                        style={{
                            ...tooltipStyle, position: "absolute", top: "0.25rem", touchAction: "pan-y",
                            left: `clamp(0.25rem, ${touch.left + 8}px, calc(100% - min(12rem, 55vw) - 0.25rem))`,
                        }}
                    >
                        {tooltipLabel(touch.point.round, touch.point)}
                        <div>{`Share price: ${priceLabel(touch.point.value)}`}</div>
                    </div>
                )}
            </div>
            {hasOnePrice && game.status !== "finished" && <p className="stock-chart-hint">More prices appear after each round settles.</p>}
            <div className="visually-hidden">
                <table>
                    <caption>{`${stock.name} price history`}</caption>
                    <thead>
                        <tr>
                            <th scope="col">Period</th>
                            <th scope="col">Price per share</th>
                            <th scope="col">Trades</th>
                        </tr>
                    </thead>
                    <tbody>
                        {known.map((point) => (
                            <tr key={point.round}>
                                <th scope="row">{periodLabel(point.round)}</th>
                                <td>{priceLabel(point.value ?? 0)}</td>
                                <td>{point.trades?.map((trade) => tradeLabel(trade)).join("; ")}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}
