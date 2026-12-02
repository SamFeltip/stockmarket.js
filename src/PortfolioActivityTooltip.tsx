import { Tooltip } from "recharts";
import { chartTooltipStyle } from "./chart-tooltip";
import { changeLabel, netWorthLabel, type PortfolioMarker, type PortfolioPoint } from "./portfolio-history";
import type { Player } from "./display-types";

export interface PortfolioActivity { player: Player; marker: PortfolioMarker }

export function PortfolioActivityTooltip({ activity, selected, rows, markers, height }: {
    activity: PortfolioActivity | null; selected?: Player; rows: PortfolioPoint[];
    markers: PortfolioMarker[]; height: number;
})
{
    const index = activity ? rows.findIndex(({ round }) => round >= activity.marker.position) : undefined;

    return (
        <Tooltip
            active={activity ? true : undefined}
            defaultIndex={index}
            isAnimationActive={false}
            content={({ active, label }) =>
            {
                const position = Number(label);
                const point = rows.find(({ round }) => round === position);
                if (!active || !selected || (!point && !activity))
                {
                    return null;
                }

                const marker = activity?.marker ?? markers.find((item) => item.position === position);
                const moves = activity ? [] : point?.stockMoves?.[selected._id] ?? [];
                const worth = activity ? activity.marker.value : point?.worth[selected._id];
                const change = moves.reduce((total, move) => total + move.change, marker?.change ?? 0);
                const round = marker?.round ?? Math.ceil(position);
                const timing = marker?.bargain === undefined ? "" : ` · Bargain ${marker.bargain}`;

                return (
                    <div className="portfolio-trade-tooltip" role="status" style={chartTooltipStyle(height)}>
                        <strong>{`${selected.name} · ${round === 0 ? "Start" : `Round ${round}`}${timing}`}</strong>
                        {moves.map((move) =>
                        {
                            const priceAction = move.change > 0 ? "Share price rose" : "Share price fell";

                            return (
                                <div className="portfolio-tooltip-action" key={move.stock.key}>
                                    <img src={move.stock.imagePath} alt="" />
                                    <strong>{move.stock.name}</strong>
                                    <div>
                                        {move.quote
                                            ? `${priceAction} from £${move.quote.before.toFixed(2)} to £${move.quote.after.toFixed(2)}`
                                            : priceAction}
                                    </div>
                                </div>
                            );
                        })}
                        {marker && (
                            <div className="portfolio-tooltip-action">
                                <img src={marker.imageRoot} alt="" />
                                {marker.label}
                            </div>
                        )}
                        {marker?.detail && <div>{marker.detail}</div>}
                        <div>{worth === undefined ? "Net worth unavailable" : `Net worth ${netWorthLabel(worth)}`}</div>
                        {change ? <div>{`Net worth change ${changeLabel(change)}`}</div> : null}
                    </div>
                );
            }}
        />
    );
}
