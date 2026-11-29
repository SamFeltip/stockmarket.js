import { useEffect } from "react";
import type { ReactNode } from "react";
import { AchievementNotifications } from "../Achievements";
import { SpectatorHeader } from "../SpectatorHeader";
import { RightsIssue } from "../RightsIssue";
import { useConvexAuth, useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { useAction } from "../shared";
import { useBoardSubscriptions } from "../use-board-subscriptions";
import { useRememberRecentGame } from "../recent-games";
import { GameResults } from "../GameResults";
import { PlayAnimation } from "../PlayAnimation";
import { Dashboard, Feed } from "./Dashboard";
import { RoundPresentation } from "./RoundPresentation";
import { websiteBoard } from "./presentation";
import { SpectatorLobby } from "./SpectatorLobby";
import type { Board } from "./types";
import "./spectator.css";
import "./tv-display.css";

export function SpectatorScreen({ board }: { board: Board })
{
    const skipRights = useMutation(api.rightsIssue.skip);
    const setLength = useMutation(api.games.setLength);
    const setPack = useMutation(api.games.setPack);
    const start = useMutation(api.games.start);
    const nextSpectator = useMutation(api.rounds.nextSpectator);
    const moveReveal = useMutation(api.rounds.moveReveal);
    const beginSuspensions = useMutation(api.rounds.beginSuspensions);
    const skipSuspension = useMutation(api.rounds.skipSuspension);
    const { run, busy, error } = useAction();
    const { game } = board;
    const phoneUrl = globalThis.location.origin;
    const display = websiteBoard(board);

    const back = () =>
    {
        globalThis.location.assign("/");
    };
    if (game.rightsIssue)
    {
        const issue = game.rightsIssue;

        return (
            <RightsIssue
                board={display}
                spectator
                onDecision={() => skipRights({ code: game.code,
                    insightId: issue.insightId, expectedIndex: issue.index })}
            />
        );
    }

    if (game.status === "finished")
    {
        return <main className="tv-results"><GameResults board={display} onBack={back} /></main>;
    }

    if (board.reveal)
    {
        return (
            <>
                <RoundPresentation
                    key={`${game.code}-${game.currentPeriod}`}
                    snapshot={board}
                    onMoveReveal={moveReveal}
                    onBeginSuspensions={beginSuspensions}
                    onSkipSuspension={skipSuspension}
                    busy={busy}
                    error={error}
                    onBack={back}
                    onNext={() =>
                    {
                        void run(() => nextSpectator({ code: game.code, expectedPeriod: game.currentPeriod }));
                    }}
                />
                <PlayAnimation key={`actions-${game.code}`} board={display} />
            </>
        );
    }

    if (game.status === "waiting")
    {
        return (
            <SpectatorLobby
                board={board}
                phoneUrl={phoneUrl}
                busy={busy}
                error={error}
                onPack={(pack) =>
                {
                    void run(() => setPack({ code: game.code, pack }));
                }}
                onLength={(periods) =>
                {
                    void run(() => setLength({ code: game.code, periodCount: periods - 1 }));
                }}
                onStart={() =>
                {
                    void run(() => start({ code: game.code }));
                }}
            />
        );
    }

    return (
        <>
            <main className="game-screen">
                <SpectatorHeader board={display} />
                <div className="game-layout">
                    <Dashboard board={board} phoneUrl={phoneUrl} />
                    <div className="sidebar">
                        <Feed board={board} />
                        <Link className="btn btn-secondary" to="/">Back</Link>
                    </div>
                </div>
                <footer>
                    <span>Stockmarket! · Spectator view</span>
                    <span>Tab to navigate · Enter to select</span>
                </footer>
            </main>
            <PlayAnimation key={`actions-${game.code}`} board={display} />
        </>
    );
}

export default function SpectatorPage({ loadingFallback }: { loadingFallback?: ReactNode })
{
    const { code = "" } = useParams();
    const { isAuthenticated, isLoading } = useConvexAuth();
    const connection = useConvexConnectionState();
    const board = useQuery(api.tv.board, isLoading ? "skip" : { code, separateSubscriptions: true });
    const { cursor, trades, loading } = useBoardSubscriptions(board?.game.id, board?.game.currentPeriod,
        board?.game.status !== "waiting" && !board?.historyIncludesTrades,
        board?.players.length ?? 0, board?.game.tradeHistoryStart);
    const user = useQuery(api.users.me, isAuthenticated ? {} : "skip");
    const recordSpectating = useMutation(api.profile.recordSpectating);
    const viewedGame = user && !loading && board && board.game.status !== "waiting" ? board.game.id : undefined;

    useEffect(() =>
    {
        if (viewedGame)
        {
            void recordSpectating({ gameId: viewedGame }).catch(() => undefined);
        }
    }, [viewedGame, recordSpectating]);

    useRememberRecentGame(user?._id, board?.game.code, "spectate");
    let screen;
    if (board === undefined || loading)
    {
        if (loadingFallback)
        {
            return loadingFallback;
        }

        screen = (
            <main className="center">
                <h1>Loading game…</h1>
                <Link className="btn btn-secondary" to="/">← Home</Link>
            </main>
        );
    }
    else if (board === null)
    {
        screen = (
            <main className="center">
                <h1>Game not found</h1>
                <p>Check the lobby code. This game may have been removed.</p>
                <Link className="btn btn-primary" to="/">Go back</Link>
            </main>
        );
    }
    else
    {
        const reveal = board.reveal
            ? { ...board.reveal, revealProgress: cursor ?? board.reveal.revealProgress } : null;

        screen = <SpectatorScreen key={board.game.code} board={{ ...board, reveal, trades: trades ?? board.trades }} />;
    }

    return (
        <div className="web-spectator">
            {screen}
            {viewedGame && <AchievementNotifications gameId={viewedGame} />}
            {!connection.isWebSocketConnected && (
                <div className="connection" role="status">
                    Reconnecting… Live data may be out of date. Check your internet connection.
                </div>
            )}
        </div>
    );
}
