import { useEffect, useMemo, useState } from "react";
import { usePaginatedQuery, useQueries, useQuery } from "convex/react";
import { Link, useNavigate } from "react-router-dom";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Board } from "./types";
import { RecentGameDate } from "./RecentGameDate";
import { AchievementCollection } from "./AchievementCollection";
import { PlayerProfileStats } from "./PlayerProfileStats";
import { readRecentGames, recentGamePath, type RecentGame } from "./recent-games";
import "./player-profile.css";

type PlayerGame = FunctionReturnType<typeof api.profile.games>["page"][number];
type ProfileGame = RecentGame & Partial<Pick<PlayerGame, "status" | "createdAt">>;
const pageSize = 8;
const statusBatchSize = 64;

function ProfileRecentGames({ recent, pending }: { recent: ProfileGame[]; pending: boolean })
{
    return (
        <section className="card card-green profile-section" aria-labelledby="profile-games-title">
            <div className="profile-section-heading">
                <h2 id="profile-games-title">Recent games</h2>
                {pending ? <p role="status">Updating…</p>
                    : (recent.length > 0 && <p>{`${recent.length} ${recent.length === 1 ? "game" : "games"}`}</p>)}
            </div>
            <div className="profile-recent-content">
                {recent.length > 0 ? (
                    <ul className="profile-game-list list-unstyled" aria-label="Game history">
                        {recent.map((game) => (
                            <li key={game.code}>
                                <Link
                                    className={`btn ${game.status && game.status !== "finished" ? "btn-primary" : "btn-outline-light"}`}
                                    to={recentGamePath(game)}
                                    title={game.code.toUpperCase()}
                                >
                                    <strong>{game.code.toUpperCase()}</strong>
                                    {game.status ? (
                                        <span>{game.status === "finished" ? "Completed" : (game.status === "waiting" ? "In lobby" : "In progress")}</span>
                                    ) : <span className="profile-placeholder profile-placeholder-status" aria-hidden="true" />}
                                    {game.createdAt === undefined
                                        ? <span className="profile-placeholder profile-placeholder-date" aria-hidden="true" />
                                        : <RecentGameDate createdAt={game.createdAt} />}
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : (!pending && <p className="profile-empty">Your games will appear here.</p>)}
            </div>
        </section>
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
    const recentPending = statusResults.includes(undefined);
    const historyPending = status !== "Exhausted";
    const visits = new Map<string, ProfileGame>(recent.flatMap((game) =>
    {
        const entry = siteGames.get(game.code) ?? visitedStatuses.get(game.code);

        return entry || recentPending
            ? [[game.code, { ...game, status: entry?.status, createdAt: entry?.createdAt }] as const] : [];
    }));
    for (const { code, status: gameStatus, createdAt } of results)
    {
        if (!visits.has(code))
        {
            visits.set(code, { code, view: "play", status: gameStatus, createdAt });
        }
    }

    const earned = new Set([
        ...(details?.earned ?? []),
        ...results.flatMap(({ performance }) => performance?.earned ?? []),
    ]);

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

            <ProfileRecentGames recent={[...visits.values()]} pending={historyPending || recentPending} />
            <PlayerProfileStats
                games={results}
                stockNames={details?.stockNames}
                historyPending={historyPending}
                hasRecentGames={recent.length > 0 || results.length > 0}
            />
            <AchievementCollection earned={earned} pending={historyPending || details === undefined} />
        </main>
    );
}
