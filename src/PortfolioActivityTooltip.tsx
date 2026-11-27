import { Tooltip } from "recharts";
import { chartTooltipStyle } from "./chart-tooltip";
import { changeLabel, netWorthLabel, type PortfolioMarker } from "./portfolio-history";
import type { Player } from "./display-types";

export interface PortfolioActivity { player: Player; marker: PortfolioMarker }

export function PortfolioActivityTooltip({ activity, index, height }: {
    activity: PortfolioActivity | null; index?: number; height: number;
})
{
    const marker = activity?.marker;
    const timing = marker?.bargain === undefined ? "" : ` · Bargain ${marker.bargain}`;

    return (
        <Tooltip
            active={Boolean(activity)}
            defaultIndex={index}
            isAnimationActive={false}
            cursor={false}
            content={() => activity && marker ? (
                <div className="portfolio-trade-tooltip" role="status" style={chartTooltipStyle(height)}>
                    <strong>{`${activity.player.name} · Round ${marker.round}${timing}`}</strong>
                    <div className="portfolio-tooltip-action">
                        <img src={marker.imageRoot} alt="" />
                        {marker.label}
                    </div>
                    {marker.detail && <div>{marker.detail}</div>}
                    <div>{`Net worth ${netWorthLabel(marker.value)}`}</div>
                    {marker.change ? <div>{`Net worth change ${changeLabel(marker.change)}`}</div> : null}
                </div>
            ) : null}
        />
    );
}
