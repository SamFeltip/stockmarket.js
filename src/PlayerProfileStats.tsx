import type { FunctionReturnType } from "convex/server";
import type { api } from "../convex/_generated/api";
import { packIds, type Pack } from "../shared/packs";
import { packPresentation } from "./pack-presentation";
import { PackIcon } from "./PackIcon";
import { money } from "./shared";

type PlayerGame = FunctionReturnType<typeof api.profile.games>["page"][number];
interface StockName { key: number; name: string }

const percent = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 0 });
const pounds = (amount: number) => `£${money(Math.round(amount))}`;

function modeStats(games: PlayerGame[], names: ReadonlyMap<number, string>)
{
    const started = games.flatMap(({ performance }) => performance ? [performance] : []);
    const finished = started.flatMap(({ finalWorth }) => finalWorth === null ? [] : [finalWorth]);
    const wins = started.filter(({ rank }) => rank === 1).length;
    const purchases = new Map<number, number>();
    for (const game of started)
    {
        for (const { key, purchases: count } of game.stocks)
        {
            purchases.set(key, (purchases.get(key) ?? 0) + count);
        }
    }

    const favourites = [...purchases.entries()].flatMap(([key, count]) =>
    {
        const name = names.get(key);

        return name ? [{ name, count }] : [];
    }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3);

    const average = finished.length > 0 ? pounds(finished.reduce((sum, value) => sum + value, 0) / finished.length) : "—";
    const best = finished.length > 0 ? pounds(Math.max(...finished)) : "—";
    const winRate = finished.length > 0 ? percent.format(wins / finished.length) : "—";
    const trades = started.reduce((sum, game) => sum + game.trades, 0);

    return { average, best, winRate, completed: finished.length, trades, favourites };
}

function ModeCard({ pack, stats, namesPending }: {
    pack?: Pack;
    stats?: ReturnType<typeof modeStats>;
    namesPending: boolean;
})
{
    return (
        <article className="bg-dark profile-mode" aria-hidden={pack === undefined ? true : undefined}>
            <h3>
                {pack === undefined ? <span className="profile-placeholder profile-placeholder-heading" /> : (
                    <>
                        <PackIcon pack={pack} />
                        {packPresentation[pack].name}
                    </>
                )}
            </h3>
            <dl>
                <div className="profile-mode-average">
                    <dt>Average final net worth</dt>
                    <dd>{stats?.average ?? "—"}</dd>
                </div>
                <div>
                    <dt>Best final net worth</dt>
                    <dd>{stats?.best ?? "—"}</dd>
                </div>
                <div>
                    <dt>Win rate</dt>
                    <dd>{stats?.winRate ?? "—"}</dd>
                </div>
                <div>
                    <dt>Games finished</dt>
                    <dd>{stats?.completed ?? "—"}</dd>
                </div>
                <div>
                    <dt>Trades</dt>
                    <dd>{stats?.trades ?? "—"}</dd>
                </div>
            </dl>
            <div className="profile-favourites">
                <h4>Favourite stocks</h4>
                <p>
                    {namesPending ? <span className="profile-placeholder profile-placeholder-date" aria-hidden="true" />
                        : (stats?.favourites.map(({ name }) => name).join(" · ") || "—")}
                </p>
            </div>
        </article>
    );
}

export function PlayerProfileStats({ games, stockNames, historyPending, hasRecentGames }: {
    games: PlayerGame[];
    stockNames?: StockName[];
    historyPending: boolean;
    hasRecentGames: boolean;
})
{
    const names = new Map(stockNames?.map(({ key, name }) => [key, name]));
    const modes = packIds.map((pack) =>
    {
        const played = games.filter((game) => game.pack === pack && game.performance);

        return { pack, stats: played.length > 0 ? modeStats(played, names) : undefined };
    });
    const slots = historyPending && hasRecentGames ? modes : modes.filter(({ stats }) => stats);

    return (
        <section className="card card-green profile-section" aria-labelledby="profile-stats-title">
            <div className="profile-section-heading">
                <h2 id="profile-stats-title">Play stats</h2>
                {historyPending && <p role="status">Updating…</p>}
            </div>
            {slots.length > 0 && (
                <div className="profile-modes">
                    {slots.map(({ pack, stats }) => (
                        <ModeCard key={pack} pack={stats ? pack : undefined} stats={stats} namesPending={!stockNames} />
                    ))}
                </div>
            )}
            {slots.length === 0 && !historyPending && (
                <p className="profile-empty">Start a game to see stats for its play style.</p>
            )}
        </section>
    );
}
