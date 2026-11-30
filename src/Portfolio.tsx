import { cashStockKey } from "../shared/chance-cards";
import { PortfolioHistoryChart } from "./PortfolioHistoryChart";
import { Insights, money } from "./shared";
import { StockInsightChange } from "./StockInsightChange";
import type { Board, Player } from "./types";

import { NpcIdentity } from "./npc/NpcIdentity";
import "./portfolio.css";

export function Portfolio({ board, player }: { board: Board; player: Player })
{
    const own = player._id === board.player._id;
    const stocks = board.stocks.filter((stock) => stock.display);
    const insights = own ? board.insights.filter((card) => !card.chanceKind && card.stockKey !== cashStockKey) : [];

    return (
        <div id="player-portfolio" className={`flex-fill p-3 gap-3 ${own ? "is-current-player" : ""}`}>
            <div id="portfolio">
                {player.kind === "npc" && (
                    <div className="d-flex gap-3 align-items-center">
                        <img className="rounded" width={60} height={60} src={player.profileRoot} alt={player.name} />
                        <div>
                            <h3 className="text-black">{player.name}</h3>
                            <NpcIdentity player={player} showTagline />
                        </div>
                    </div>
                )}
                <h4 className="text-black">Portfolio</h4>
                <div className="portfolio-holdings d-lg-flex flex-row justify-content-between flex-wrap">
                    {stocks.map((stock) => (
                        <div className="d-flex flex-column align-items-center px-lg-4" key={stock.key}>
                            <img height={50} src={stock.imagePath} alt={stock.name} />
                            <p className="text-black">{player.holdings.find((item) => item.stockKey === stock.key)?.quantity ?? 0}</p>
                            {own && (
                                <StockInsightChange
                                    insights={insights}
                                    stockKey={stock.key}
                                    game={board.game}
                                />
                            )}
                        </div>
                    ))}
                </div>
            </div>
            <section id="portfolio-history" aria-labelledby="portfolio-history-title">
                <h4 id="portfolio-history-title" className="text-black">Net Worth Over Time</h4>
                {board.portfolioHistory
                    ? (
                        <PortfolioHistoryChart
                            key={player._id}
                            board={board}
                            players={[player]}
                            selectedId={player._id}
                        />
                    )
                    : <div className="results-chart" role="status">Loading net worth chart…</div>}
            </section>
            {own && (
                <div id="insights" className="flex-column gap-2">
                    <h4 className="text-black">Your Insights</h4>
                    <Insights insights={insights} stocks={board.stocks} />
                </div>
            )}
            <div id="net-worth" className="gap-2">
                <h4 className="text-black">Net Worth</h4>
                <div id="graph" className="d-flex flex-row gap-3">
                    {[[player.cash, "Cash"], [player.netWorth, "Net Worth"]].map(([value, title]) => (
                        <div className="card flex-fill" key={title}>
                            <div className="card-body text-center d-flex flex-column justify-content-center align-items-center">
                                <p>
                                    £
                                    {money(Number(value))}
                                </p>
                                <p className="text-secondary">{title}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <div id="player-info" className="d-flex flex-column gap-2">
                <h4 className="text-black">Info</h4>
                <div id="info-details" className="d-flex flex-column d-lg-grid gap-3">
                    {[[`${player.ranking} / ${board.players.length}`, "Ranking"], [player.holdings.reduce((sum, item) => sum + item.quantity, 0), "Total Shares"]].map(([value, title]) => (
                        <div className="card flex-fill" key={title}>
                            <div className="card-body text-center">
                                <p>{value}</p>
                                <p className="text-secondary">{title}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
