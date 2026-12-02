import { Marquee } from "./Marquee";
import { StockHistoryChart } from "./StockHistoryChart";
import { stockHistory } from "./stock-history";
import type { Board, Stock } from "./display-types";

function HistoryCard({ game, stock, selected, onSelect, trades, tabbable }: {
    game: Board["game"]; stock: Stock; selected: boolean; onSelect: (stockKey: number) => void; trades: Board["trades"];
    tabbable: boolean;
})
{
    const history = stockHistory(game, stock.key, false, trades);

    return (
        <button
            type="button"
            className="history-card result-stock-button bg-white text-black rounded"
            aria-pressed={selected}
            aria-controls="results-main-chart"
            aria-label={`Show ${stock.name} price history`}
            tabIndex={tabbable ? undefined : -1}
            onClick={() => onSelect(stock.key)}
        >
            <span className="history-chart">
                <span>
                    <img src={stock.imagePath} alt="" draggable={false} />
                    <strong>{stock.name}</strong>
                </span>
                <StockHistoryChart name={stock.name} history={history} />
            </span>
            <span className="history-stats">
                {([["Starting value", history.start], ["Max value", history.max], ["Min value", history.min]] as const).map(([label, value]) => (
                    <span key={label}>
                        <strong>{`£${value.toFixed(2)}`}</strong>
                        <small className="history-stat-label">{label}</small>
                        <small className="history-stat-short-label">{label.split(" ", 1)[0]}</small>
                    </span>
                ))}
            </span>
        </button>
    );
}

export function StockHistoryStrip({ board, stockKey, onSelect }: {
    board: Board; stockKey: number | null; onSelect: (stockKey: number) => void;
})
{
    return (
        <section className="stock-history-strip" aria-label="Final stock price histories">
            <Marquee label="Stock price histories. Swipe or use the arrow keys to browse">
                {(tabbable) => board.stocks.filter((stock) => stock.display).map((stock) => (
                    <HistoryCard
                        key={stock.key}
                        game={board.game}
                        trades={board.trades}
                        stock={stock}
                        selected={stock.key === stockKey}
                        onSelect={onSelect}
                        tabbable={tabbable}
                    />
                ))}
            </Marquee>
        </section>
    );
}
