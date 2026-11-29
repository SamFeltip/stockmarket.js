import { gamePeriodCount } from "../shared/packs";
import { PackControl } from "./PackControl";
import { GameLengthControl } from "./GameLengthControl";
import { maximumPlayers, minimumPlayers } from "../shared/rules";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { Alert, Loading, useAction } from "./shared";
import { JoinError } from "./JoinError";
import { useBoardSubscriptions } from "./use-board-subscriptions";
import { useRememberRecentGame } from "./recent-games";
import { AchievementNotifications } from "./Achievements";
import { Playing } from "./Playing";
import { PlayAnimation } from "./PlayAnimation";
import { RoundEnd } from "./RoundEnd";
import type { Board } from "./types";

import { NpcLobbyControls } from "./npc/NpcLobbyControls";
import { LaunchGameButton } from "./npc/LaunchGameButton";

export function Waiting({ board }: { board: Board })
{
    const setPack = useMutation(api.games.setPack);
    const setLength = useMutation(api.games.setLength);
    const start = useMutation(api.games.start);
    const leave = useMutation(api.games.leave);
    const navigate = useNavigate();
    const { run, busy, error } = useAction();
    const { game, players, user } = board;
    const host = game.hostId === user._id;

    return (
        <main className="npc-waiting-room position-relative overflow-x-hidden d-flex flex-column justify-content-center">
            <div className="container-fluid rounded text-center d-flex flex-column justify-content-center" style={{ width: "95vw", minHeight: "95vh" }}>
                <Alert message={error} />
                <p>Lobby code:</p>
                <h2 className="primary">{game.code}</h2>
                <p>
                    Waiting for players to join (
                    {players.length}
                    {" "}
                    {`/ ${maximumPlayers})`}
                </p>
                <NpcLobbyControls board={board} />
                <PackControl
                    pack={game.pack}
                    busy={busy}
                    onChange={host ? (pack) =>
                    {
                        void run(() => setPack({ code: game.code, pack }));
                    } : undefined}
                />
                <div className="py-3">
                    <p className="pb-2">Game length</p>
                    <GameLengthControl
                        periods={gamePeriodCount(game)}
                        pack={game.pack}
                        busy={busy}
                        onChange={host ? (periods) =>
                        {
                            void run(() => setLength({ code: game.code, periodCount: periods - 1 }));
                        } : undefined}
                    />
                </div>
                <div className="py-3">
                    <div id="game-actions" className="d-flex flex-row w-100 justify-content-center gap-3">
                        <button
                            className="btn btn-secondary w-100"
                            style={{ maxWidth: "14rem" }}
                            disabled={busy}
                            onClick={() =>
                            {
                                void run(async () =>
                                {
                                    await leave({ code: game.code });
                                    await navigate("/");
                                });
                            }}
                        >
                            Back
                        </button>
                        {host && (
                            <LaunchGameButton
                                disabled={busy || players.length < minimumPlayers}
                                onLaunch={() =>
                                {
                                    void run(() => start({ code: game.code }));
                                }}
                            />
                        )}
                    </div>
                </div>
            </div>
        </main>
    );
}

function ConnectedGame({ code, loadingFallback }: { code: string; loadingFallback: ReactNode })
{
    const live = useQuery(api.board.get, { code, separateSubscriptions: true });
    const { cursor, trades, loading } = useBoardSubscriptions(live?.game._id, live?.game.currentPeriod,
        live?.game.status !== "waiting" && !live?.historyIncludesTrades,
        live?.players.length ?? 0, live?.game.tradeHistoryStart);

    useRememberRecentGame(live?.user._id, live?.game.code, "play");

    if (!live || loading)
    {
        return loadingFallback;
    }

    const board = { ...live, trades: trades ?? live.trades,
        game: { ...live.game, revealProgress: cursor ?? live.game.revealProgress } };
    if (board.game.status === "waiting")
    {
        return <Waiting board={board} />;
    }

    return (
        <main className="position-relative overflow-x-hidden d-flex flex-column justify-content-center">
            {board.game.status === "playing" ? <Playing key={board.game.currentPeriod} board={board} />
                : <RoundEnd key={`${board.game.currentPeriod}-${board.game.status}`} board={board} />}
            {!board.game.rightsIssue && <PlayAnimation key={`actions-${board.game.code}`} board={board} />}
            <AchievementNotifications gameId={board.game._id} />
        </main>
    );
}

export function GamePage({ loadingFallback = <Loading />, alreadyJoined = false }: {
    loadingFallback?: ReactNode; alreadyJoined?: boolean;
})
{
    const { code = "" } = useParams();
    const join = useMutation(api.games.join);
    const [joined, setJoined] = useState("");
    const [error, setError] = useState<unknown>(null);

    useEffect(() =>
    {
        if (alreadyJoined)
        {
            return;
        }

        let cancelled = false;

        void join({ code }).then(() =>
        {
            if (!cancelled)
            {
                setJoined(code);
            }
        })
            .catch((error_: unknown) =>
            {
                if (!cancelled)
                {
                    setError(error_);
                }
            });

        return () =>
        {
            cancelled = true;
        };
    }, [alreadyJoined, code, join]);

    if (error)
    {
        return <JoinError error={error} code={code} />;
    }

    return alreadyJoined || joined === code
        ? <ConnectedGame code={code} loadingFallback={loadingFallback} />
        : loadingFallback;
}
