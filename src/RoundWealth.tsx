import { cashStockKey } from "../shared/chance-cards";
import { useState } from "react";
import { RolePortrait } from "./RolePortrait";
import { money } from "./shared";
import type { Player, Stock } from "./display-types";

export function NetWorthNumber({ value, shares = false, initialValue = value, compact = false, showChange = true }: {
    value: number; shares?: boolean; initialValue?: number; compact?: boolean; showChange?: boolean;
})
{
    const [change, setChange] = useState({ value: initialValue, delta: 0, sequence: 0 });
    if (value !== change.value || (!showChange && change.delta !== 0))
    {
        setChange({ value, delta: showChange ? value - change.value : 0, sequence: change.sequence + 1 });
    }

    return (
        <span className="net-worth-number" aria-live="polite">
            {`${shares ? "" : "£"}${compact ? new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(value) : money(value)}`}
            {showChange && change.delta !== 0 && (
                <span
                    key={change.sequence}
                    aria-hidden="true"
                    className={`wealth-delta ${change.delta > 0 ? "wealth-gain" : "wealth-loss"}`}
                >
                    {`${change.delta > 0 ? "+" : "−"}${shares ? "" : "£"}${money(Math.abs(change.delta))}`}
                </span>
            )}
        </span>
    );
}

export function RoundWealth({ players, stock, changes }: {
    players: Player[]; stock?: Stock; changes?: ReadonlyMap<string, number>;
})
{
    return (
        <section id="player-view">
            <div className="round-wealth-heading">
                <h2>Net Worth</h2>
                {stock?.display && <small className="round-wealth-stock-name">{stock.name}</small>}
            </div>
            <div className="round-wealth-players">
                {players.map((player) =>
                {
                    const change = changes?.get(player._id);
                    const changeTone = change === undefined || change === 0 ? ""
                        : (change > 0 ? " wealth-gain" : " wealth-loss");

                    return (
                        <div className="round-wealth-card card card-green align-items-center text-center" key={player._id}>
                            <RolePortrait
                                name={player.name}
                                profileRoot={player.profileRoot}
                                role={stock?.display
                                    ? player.roles?.find((item) => item.stockKey === stock.key)?.role
                                    : undefined}
                            />
                            <span className="round-player-name">{player.name}</span>
                            <NetWorthNumber value={player.netWorth} showChange={change === undefined} />
                            {stock?.key === cashStockKey && (
                                <span className="round-player-holdings round-player-cash">
                                    {"Cash "}
                                    <NetWorthNumber value={player.cash} showChange={change === undefined} />
                                </span>
                            )}
                            {stock?.display && (
                                <span className="round-player-holdings">
                                    {money(player.holdings.find((holding) =>
                                        holding.stockKey === stock.key)?.quantity ?? 0)}
                                    {" "}
                                    <span className="round-holding-stock-name">{`${stock.name} `}</span>
                                    shares
                                </span>
                            )}
                            {change !== undefined && (
                                <span className={`round-player-change fw-bold${changeTone}`}>
                                    {`Change ${change > 0 ? "+" : (change < 0 ? "−" : "")}£${money(Math.abs(change))}`}
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
