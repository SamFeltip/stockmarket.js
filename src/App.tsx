import { Component, lazy, Suspense, useEffect } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import { Link, matchPath, Navigate, NavigationType, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { AuthPage } from "./AuthPage";
import { Home, GameList, Users, CatalogEditor } from "./Pages";
import { PlayerProfile } from "./PlayerProfile";
import { CreateGame, openingLobbyDraft } from "./CreateGame";
import { friendlyError } from "./errors";
import { Loading } from "./shared";
import type { Board } from "./types";

const loadSpectator = async () => import("./spectator/SpectatorPage");
const loadGame = async () => ({ default: (await import("./GamePage")).GamePage });
const SpectatorPage = lazy(loadSpectator);
const GamePage = lazy(loadGame);
const preloadLobby = (spectate: boolean) => spectate ? loadSpectator() : loadGame();

class Boundary extends Component<{ children: ReactNode }, { message: string }>
{
    state = { message: "" };
    static getDerivedStateFromError(error: Error)
    {
        return { message: friendlyError(error) };
    }

    componentDidCatch(_error: Error, _info: ErrorInfo)
    { /* Error is displayed by the route boundary. */ }

    render()
    {
        if (this.state.message)
        {
            return (
                <main className="d-flex justify-content-center align-items-center gap-3 p-3">
                    <div className="alert alert-danger" role="alert">{this.state.message}</div>
                    <Link className="btn btn-primary" to="/">Go Back</Link>
                </main>
            );
        }

        return this.props.children;
    }
}

function Logout()
{
    const { signOut } = useAuthActions();

    useEffect(() =>
    {
        void signOut();
    }, [signOut]);

    return <Loading />;
}

function ProtectedRoutes({ user, loading, alreadyJoined }: {
    user?: Board["user"]; loading: ReactNode; alreadyJoined: boolean;
})
{
    if (!user)
    {
        return loading;
    }

    return (
        <Routes>
            <Route path="/player" element={<PlayerProfile user={user} />} />
            <Route path="/games" element={<GameList />} />
            <Route
                path="/games/show/:code"
                element={(
                    <Suspense fallback={loading}>
                        <GamePage loadingFallback={loading} alreadyJoined={alreadyJoined} />
                    </Suspense>
                )}
            />
            <Route path="/users" element={<Users />} />
            <Route path="/users/show/:id" element={<Users single />} />
            <Route path="/insights" element={<CatalogEditor />} />
            <Route path="/logout" element={<Logout />} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}

function AppRoutes()
{
    const { isAuthenticated, isLoading } = useConvexAuth();
    const location = useLocation();
    const navigationType = useNavigationType();
    const { pathname } = location;
    const spectator = matchPath("/spectate/:code", pathname);
    const destinationCode = spectator?.params.code ?? matchPath("/games/show/:code", pathname)?.params.code;
    const lobbyCode = location.state === "home-lobby" ? destinationCode : undefined;
    const opening = destinationCode
        ? openingLobbyDraft(location.state, destinationCode, Boolean(spectator))
        : undefined;
    // Creation seats the player host before the new lobby route opens.
    const alreadyJoined = Boolean(opening) && navigationType === NavigationType.Push;
    const user = useQuery(api.users.me, isAuthenticated && (!spectator || lobbyCode) ? {} : "skip");
    const lobbyLoading = opening ? <CreateGame opening={opening} /> : (lobbyCode
        ? <Home user={user} pending={{ code: lobbyCode, intent: spectator ? "spectate" : "join" }} />
        : undefined);
    const loading = lobbyLoading ?? <Loading />;
    if (pathname === "/" && (isLoading || isAuthenticated))
    {
        return <Home user={user} />;
    }

    if (matchPath("/games/new", pathname) && (isLoading || isAuthenticated))
    {
        return <CreateGame ready={isAuthenticated} preload={preloadLobby} />;
    }

    if (isLoading)
    {
        return loading;
    }

    return (
        <Routes>
            <Route path="/spectate/:code" element={<Suspense fallback={loading}><SpectatorPage loadingFallback={lobbyLoading} /></Suspense>} />
            <Route
                path="*"
                element={isAuthenticated ? (
                    <ProtectedRoutes user={user} loading={loading} alreadyJoined={alreadyJoined} />
                ) : (
                    <Routes>
                        <Route path="/signup" element={<AuthPage signup />} />
                        <Route path="*" element={<AuthPage />} />
                    </Routes>
                )}
            />
        </Routes>
    );
}

export function App()
{
    const { key } = useLocation();

    return <Boundary key={key}><AppRoutes /></Boundary>;
}
