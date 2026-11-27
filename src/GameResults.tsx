import { lazy, Suspense, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { netWorthLabel } from "./portfolio-history";
import { PortfolioHistoryChart } from "./PortfolioHistoryChart";
import { StockHistoryStrip } from "./StockHistoryStrip";
import type { Board } from "./display-types";
import "./game-results.css";

const StockPriceChart = lazy(() => import("./StockPriceChart"));

type ResultsSelection = { playerId: string } | { stockKey: number } | null;

export function GameResults({ board, onBack }: { board: Board; onBack?: () => void })
{
    const players = [...board.players].sort((a, b) => b.netWorth - a.netWorth);
    const [selection, setSelection] = useState<ResultsSelection>(players[0] ? { playerId: players[0]._id } : null);
    const chart = useRef<HTMLElement>(null);
    const selectedId = selection && "playerId" in selection ? selection.playerId : null;
    const stockKey = selection && "stockKey" in selection ? selection.stockKey : null;
    const stock = board.stocks.find((item) => item.key === stockKey);
    const chartTitle = stock?.name ?? "Net worth over time";

    function selectPlayer(id: string)
    {
        setSelection({ playerId: id });
    }

    return (
        <div className="game-results card card-green text-center">
            <header className="results-heading">
                <p>Game finished</p>
                <h1>{`${players[0]?.name ?? ""} wins!`}</h1>
            </header>
            <div className="results-main">
                <ol className="results-leaderboard" aria-label="Final rankings">
                    {players.map((player) => (
                        <li key={player._id}>
                            <button
                                type="button"
                                className="result-player-button"
                                aria-pressed={selectedId === player._id}
                                aria-controls="results-main-chart"
                                onClick={() => selectPlayer(player._id)}
                            >
                                <span className="result-rank">{player.ranking}</span>
                                <img className="rounded" src={player.profileRoot} alt="" />
                                <span>
                                    <strong>{player.name}</strong>
                                    <span>{`Net worth ${netWorthLabel(player.netWorth)}`}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ol>
                <section
                    ref={chart}
                    id="results-main-chart"
                    className="results-main-chart bg-white text-black rounded"
                    aria-label="Game history"
                >
                    <h2 aria-live="polite" title={chartTitle}>
                        {stock && <img src={stock.imagePath} alt="" />}
                        <span>{chartTitle}</span>
                    </h2>
                    {stock
                        ? (
                            <Suspense fallback={<p role="status">Loading price chart…</p>}>
                                <StockPriceChart
                                    game={board.game}
                                    stock={stock}
                                    trades={board.trades}
                                    comparisonStocks={board.stocks}
                                />
                            </Suspense>
                        )
                        : (
                            <PortfolioHistoryChart
                                board={board}
                                players={players}
                                selectedId={selectedId}
                                onSelectPlayer={selectPlayer}
                            />
                        )}
                </section>
            </div>
            <StockHistoryStrip
                board={board}
                stockKey={stockKey}
                onSelect={(key) =>
                {
                    setSelection({ stockKey: key });

                    if (!stock && chart.current && chart.current.getBoundingClientRect().top < 0)
                    {
                        chart.current.scrollIntoView({ block: "start" });
                    }
                }}
            />
            <footer className="results-footer">{onBack ? <button className="btn btn-primary" onClick={onBack}>Go Back</button> : <Link className="btn btn-primary" to="/">Go Back</Link>}</footer>
        </div>
    );
}
