import { HomeStart } from "./HomeStart";
import { RecentGameDate } from "./RecentGameDate";
import { readRecentGames, recentGamePath } from "./recent-games";
import { useMutation, useQuery } from "convex/react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { Alert, Loading, useAction, formText } from "./shared";
import type { Board } from "./types";

interface LobbyRequest { code: string; intent: "join" | "spectate" }

export function Home({ user, pending }: { user?: Board["user"]; pending?: LobbyRequest })
{
    const navigate = useNavigate();
    const recentGames = user ? readRecentGames(user._id).slice(0, 3) : [];
    const recentDetails = useQuery(api.profile.recentStatuses, recentGames.length > 0
        ? { codes: recentGames.map(({ code }) => code) } : "skip");
    const creationDates = new Map(recentDetails?.map(({ code, createdAt }) => [code, createdAt]));

    return (
        <main className="home-page d-flex flex-column">
            <span className="visually-hidden" role="status">
                {pending ? (pending.intent === "spectate" ? "Opening spectator view…" : "Joining game…")
                    : (user ? "" : "Loading home page…")}
            </span>
            <div className="home-profile">
                {user ? (
                    <Link to="/player" aria-label={`Player profile for ${user.name}`} className="d-flex flex-row align-items-center gap-2 text-decoration-none">
                        <img height={64} width={64} className="rounded-circle" src={user.profileRoot} alt="" />
                        <span className="text-white text-capitalize">{user.name}</span>
                    </Link>
                ) : (
                    <div className="d-flex align-items-center gap-2" aria-hidden="true">
                        <span className="home-avatar-placeholder rounded-circle" />
                        <span className="home-name-placeholder rounded" />
                    </div>
                )}
            </div>
            <div className="home-card container-fluid rounded d-flex justify-content-center card card-green">
                <header className="card-header text-center">
                    <h1 id="stockmarket-header">Stockmarket!</h1>
                </header>
                <div id="home-screen" className="card-body d-grid gap-3">
                    <form
                        className="home-join bg-dark rounded text-center"
                        onSubmit={(event) =>
                        {
                            event.preventDefault();

                            if (pending)
                            {
                                return;
                            }

                            const form = new FormData(event.currentTarget, (event.nativeEvent).submitter);
                            const code = formText(form, "game").trim().toLowerCase();
                            const path = form.get("intent") === "spectate" ? "/spectate" : "/games/show";

                            void navigate(`${path}/${encodeURIComponent(code)}`, { state: "home-lobby" });
                        }}
                    >
                        <h3>Join game</h3>
                        <input
                            className="text-center form-control mb-3"
                            type="text"
                            name="game"
                            defaultValue={pending?.code}
                            placeholder="Lobby number"
                            aria-label="Lobby number"
                            readOnly={Boolean(pending)}
                            maxLength={32}
                            pattern="[a-zA-Z0-9_\-]+"
                            required
                        />
                        <div className="home-join-actions d-flex justify-content-center gap-2">
                            <button
                                type="submit"
                                className="btn btn-primary position-relative"
                                disabled={Boolean(pending)}
                                aria-busy={pending?.intent === "join"}
                            >
                                <span className={pending?.intent === "join" ? "opacity-0" : undefined}>Join</span>
                                {pending?.intent === "join" && (
                                    <span className="lobby-submit-spinner spinner-border spinner-border-sm" aria-hidden="true" />
                                )}
                            </button>
                            <button
                                type="submit"
                                name="intent"
                                value="spectate"
                                className="btn btn-outline-light position-relative"
                                disabled={Boolean(pending)}
                                aria-busy={pending?.intent === "spectate"}
                            >
                                <span className={pending?.intent === "spectate" ? "opacity-0" : undefined}>Spectate</span>
                                {pending?.intent === "spectate" && (
                                    <span className="lobby-submit-spinner spinner-border spinner-border-sm" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </form>
                    <HomeStart disabled={!user || Boolean(pending)} />
                    {(!user || recentGames.length > 0) && (
                        <section className="home-recent text-center" aria-labelledby="recent-games-heading">
                            <h3 id="recent-games-heading">Recent games</h3>
                            {user ? (
                                <div className="home-recent-games">
                                    {recentGames.map((game) => (
                                        <Link
                                            key={game.code}
                                            className="btn btn-outline-light text-break"
                                            to={recentGamePath(game)}
                                        >
                                            {game.code.toUpperCase()}
                                            <RecentGameDate createdAt={creationDates.get(game.code)} />
                                        </Link>
                                    ))}
                                </div>
                            ) : (
                                <div className="home-recent-games justify-content-center" aria-hidden="true">
                                    <span className="home-recent-placeholder rounded" />
                                    <span className="home-recent-placeholder rounded" />
                                    <span className="home-recent-placeholder rounded" />
                                </div>
                            )}
                        </section>
                    )}
                </div>
            </div>
        </main>
    );
}

export function GameList()
{
    const games = useQuery(api.games.list);
    if (!games)
    {
        return <Loading />;
    }

    return (
        <main className="d-flex flex-column justify-content-center p-2">
            <div className="container rounded">
                <div className="d-flex justify-content-between pb-3">
                    <h1 className="primary">Games</h1>
                    <Link className="d-flex align-items-center btn btn-primary" to="/games/new">New Game</Link>
                </div>
                {games.map((game) => (
                    <div className="row border rounded px-3 py-4" key={game._id}>
                        <div className="col-md-4">
                            <h2 className="text-break">
                                ID:
                                {game.code}
                            </h2>
                            <Link className="btn btn-default btn-outline-secondary" to={`/games/show/${game.code}`}>View Game</Link>
                        </div>
                    </div>
                ))}
            </div>
        </main>
    );
}

export function Users({ single = false }: { single?: boolean })
{
    const users = useQuery(api.users.list);
    const { id } = useParams();
    if (!users)
    {
        return <Loading />;
    }

    return (
        <div className="text-break">
            {single ? users.find((user) => user._id === id)?.name ?? "No user found!"
                : users.map((user) => <p key={user._id}>{user.name}</p>)}
        </div>
    );
}

export function CatalogEditor()
{
    const insights = useQuery(api.catalogAdmin.list);
    const update = useMutation(api.catalogAdmin.updateDescription);
    const { run, busy, error } = useAction();
    if (!insights)
    {
        return <Loading />;
    }

    return (
        <div className="container">
            <h1>Legacy insights</h1>
            <p>Active games use the decks saved at launch. This editor is for archived insight records.</p>
            <Alert message={error} />
            {insights.map((insight) => (
                <div className="card mb-2" key={insight._id} id={`insight-${insight.key}`}>
                    <div className="card-header d-flex flex-row align-items-center gap-2 py-2">
                        <img
                            height={50}
                            src={insight.stock?.imagePath}
                            alt={insight.stock?.name}
                        />
                        <h1 className="text-black mb-0">{insight.stock?.name}</h1>
                    </div>
                    <div className="card-body">
                        <form onSubmit={(event) =>
                        {
                            event.preventDefault();
                            const description = formText(new FormData(event.currentTarget), "Description");

                            void run(() => update({ insightId: insight._id, description }));
                        }}
                        >
                            <div className="row g-2">
                                <div className="col-4 col-sm-2"><input className="form-control text-center" aria-label="Value" value={`£${insight.value.toFixed(2)}`} disabled /></div>
                                <div className="col-8"><input className="form-control" name="Description" aria-label="Description" defaultValue={insight.description} required /></div>
                                <div className="col-12 col-sm-2"><button type="submit" className="btn btn-secondary w-100" disabled={busy}>Update</button></div>
                            </div>
                        </form>
                    </div>
                </div>
            ))}
        </div>
    );
}
