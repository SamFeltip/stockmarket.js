import { useEffect, useMemo, useState } from "react";
import { usePaginatedQuery, useQueries, useQuery } from "convex/react";
import { Link, useNavigate } from "react-router-dom";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import { packIds } from "../shared/packs";
import type { Board } from "./types";
import { packPresentation } from "./pack-presentation";
import { PackIcon } from "./PackIcon";
import { RecentGameDate } from "./RecentGameDate";
import { AchievementCollection } from "./Achievements";
import { money } from "./shared";
import { readRecentGames, recentGamePath, type RecentGame } from "./recent-games";
import "./player-profile.css";

type PlayerGame = FunctionReturnType<typeof api.profile.games>["page"][number];
type ProfileGame = RecentGame & Pick<PlayerGame, "status" | "createdAt">;
const pageSize = 8;
const statusBatchSize = 64;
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

function ProfileContent({ games, recent, stockNames, earnedRewards }: {
    games: PlayerGame[];
    recent: ProfileGame[];
    stockNames: { key: number; name: string }[];
    earnedRewards: string[];
})
{
    const earned = new Set([...earnedRewards, ...games.flatMap(({ performance }) => performance?.earned ?? [])]);
    const names = new Map(stockNames.map(({ key, name }) => [key, name]));
    const modes = packIds.flatMap((pack) =>
    {
        const played = games.filter((game) => game.pack === pack && game.performance);

        return played.length > 0 ? [{ pack, stats: modeStats(played, names) }] : [];
    });

    return (
        <>
            <section className="card card-green profile-section" aria-labelledby="profile-games-title">
                <div className="profile-section-heading">
                    <h2 id="profile-games-title">Recent games</h2>
                    {recent.length > 0 && (
                        <p>
                            {recent.length}
                            {" "}
                            {recent.length === 1 ? "game" : "games"}
                        </p>
                    )}
                </div>
                {recent.length > 0 ? (
                    <ul className="profile-game-list list-unstyled" aria-label="Game history">
                        {recent.map((game) => (
                            <li key={game.code}>
                                <Link
                                    className={`btn ${game.status === "finished" ? "btn-outline-light" : "btn-primary"}`}
                                    to={recentGamePath(game)}
                                >
                                    <strong>{game.code.toUpperCase()}</strong>
                                    <span>{game.status === "finished" ? "Completed" : (game.status === "waiting" ? "In lobby" : "In progress")}</span>
                                    <RecentGameDate createdAt={game.createdAt} />
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : <p className="profile-empty">Your games will appear here.</p>}
            </section>

            <section className="card card-green profile-section" aria-labelledby="profile-stats-title">
                <div className="profile-section-heading">
                    <h2 id="profile-stats-title">Play stats</h2>
                </div>
                {modes.length === 0 && <p className="profile-empty">Start a game to see stats for its play style.</p>}
                {modes.length > 0 && (
                    <div className="profile-modes">
                        {modes.map(({ pack, stats }) => (
                            <article key={pack} className="bg-dark profile-mode">
                                <h3>
                                    <PackIcon pack={pack} />
                                    {packPresentation[pack].name}
                                </h3>
                                <dl>
                                    <div className="profile-mode-average">
                                        <dt>Average final net worth</dt>
                                        <dd>{stats.average}</dd>
                                    </div>
                                    <div>
                                        <dt>Best final net worth</dt>
                                        <dd>{stats.best}</dd>
                                    </div>
                                    <div>
                                        <dt>Win rate</dt>
                                        <dd>{stats.winRate}</dd>
                                    </div>
                                    <div>
                                        <dt>Games finished</dt>
                                        <dd>{stats.completed}</dd>
                                    </div>
                                    <div>
                                        <dt>Trades</dt>
                                        <dd>{stats.trades}</dd>
                                    </div>
                                </dl>
                                <div className="profile-favourites">
                                    <h4>Favourite stocks</h4>
                                    <p>{stats.favourites.length > 0 ? stats.favourites.map(({ name }) => name).join(" · ") : "—"}</p>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>

            <AchievementCollection earned={earned} />
        </>
    );
}

export function PlayerProfile({ user }: { user: Board["user"] })
{
    const navigate = useNavigate();
    const { results, status, loadMore } = usePaginatedQuery(api.profile.games, {}, { initialNumItems: pageSize });
    const details = useQuery(api.profile.details);
    const [recent] = useState(() => readRecentGames(user._id));
    const statusQueries = useMemo(() => Object.fromEntries(
        Array.from({ length: Math.ceil(recent.length / statusBatchSize) }, (_, batch) => [
            batch,
            { query: api.profile.recentStatuses, args: {
                codes: recent.slice(batch * statusBatchSize, (batch + 1) * statusBatchSize).map(({ code }) => code),
            } },
        ] as const),
    ), [recent]);

    type StatusResult = FunctionReturnType<typeof api.profile.recentStatuses> | undefined | Error;
    const statusResults = Object.values(useQueries(statusQueries)) as StatusResult[];

    useEffect(() =>
    {
        if (status === "CanLoadMore")
        {
            loadMore(pageSize);
        }
    }, [status, loadMore]);

    const siteGames = new Map(results.map((game) => [game.code, game]));
    const visitedStatuses = new Map(statusResults.flatMap((batch) => Array.isArray(batch)
        ? batch.map((game) => [game.code, game] as const) : []));
    const visits = new Map(recent.flatMap((game) =>
    {
        const entry = siteGames.get(game.code) ?? visitedStatuses.get(game.code);

        return entry ? [[game.code, { ...game, status: entry.status, createdAt: entry.createdAt }] as const] : [];
    }));
    for (const { code, status: gameStatus, createdAt } of results)
    {
        if (!visits.has(code))
        {
            visits.set(code, { code, view: "play", status: gameStatus, createdAt });
        }
    }

    const loading = status !== "Exhausted" || details === undefined || statusResults.includes(undefined);

    return (
        <main className="player-profile">
            <nav className="profile-nav" aria-label="Player page">
                <Link to="/" className="btn btn-outline-light">← Home</Link>
                <button type="button" className="btn btn-outline-light" onClick={() => void navigate("/logout")}>Sign out</button>
            </nav>

            <header className="card card-green profile-header">
                <img src={user.profileRoot} className="rounded-circle" alt="" />
                <h1>{user.name}</h1>
            </header>

            {loading ? (
                <div className="card card-green profile-section profile-loading" role="status">
                    <span className="spinner-border spinner-border-sm" aria-hidden="true" />
                    <p>Loading profile…</p>
                </div>
            ) : (
                <ProfileContent
                    games={results}
                    recent={[...visits.values()]}
                    stockNames={details.stockNames}
                    earnedRewards={details.earned}
                />
            )}
        </main>
    );
}
