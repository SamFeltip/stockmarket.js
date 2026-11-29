import { PackControl } from "./PackControl";
import { packDefaultPeriods, packIds, packLengths, rulesForPack, type Pack } from "../shared/packs";
import { useEffect, useState } from "react";
import { GameLengthControl } from "./GameLengthControl";
import { useMutation } from "convex/react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { Alert, formText, useAction } from "./shared";
import { LobbyCard } from "./LobbyCard";
import { randomLobbyCode } from "../shared/tv-code";

interface CreateGameDraft { code: string; pack: Pack; periods: number; spectate: boolean }

export function openingLobbyDraft(state: unknown, code: string, spectate: boolean): CreateGameDraft | undefined
{
    if (typeof state !== "object" || state === null || !("openingLobby" in state))
    {
        return;
    }

    const draft = state.openingLobby;
    if (typeof draft !== "object" || draft === null || !("code" in draft) || !("pack" in draft)
      || !("periods" in draft) || !("spectate" in draft))
    {
        return;
    }

    const pack = packIds.find((id) => id === draft.pack);
    if (pack && typeof draft.code === "string" && /^[a-zA-Z0-9_-]{1,32}$/.test(draft.code)
      && draft.code.toLowerCase() === code && typeof draft.periods === "number"
      && packLengths(pack).includes(draft.periods) && draft.spectate === spectate)
    {
        return { code: draft.code, pack, periods: draft.periods, spectate };
    }
}

export function CreateGame({ ready = true, opening, preload }: {
    ready?: boolean; opening?: CreateGameDraft; preload?: (spectate: boolean) => Promise<unknown>;
})
{
    const [defaultCode] = useState(() => opening?.code ?? randomLobbyCode());
    const [periods, setPeriods] = useState({ standard: packDefaultPeriods(), extended: packDefaultPeriods("tech") });
    const [pack, setPack] = useState<Pack>(opening?.pack ?? "classic");
    const { lengthGroup } = rulesForPack(pack);
    const selectedPeriods = opening?.periods ?? periods[lengthGroup];
    const create = useMutation(api.games.create);
    const navigate = useNavigate();
    const { run, busy: creating, error } = useAction();
    const [destination, setDestination] = useState<{ code: string; draft: CreateGameDraft }>();
    const openingLobby = Boolean(opening || destination);
    const busy = creating || openingLobby;

    useEffect(() =>
    {
        if (destination)
        {
            const { code, draft } = destination;
            const path = draft.spectate ? "/spectate" : "/games/show";

            void navigate(`${path}/${encodeURIComponent(code)}`, { state: { openingLobby: draft } });
        }
    }, [destination, navigate]);

    return (
        <LobbyCard>
            <span className="visually-hidden" role="status">
                {openingLobby ? "Opening lobby…" : (creating ? "Creating game…" : "")}
            </span>
            <form
                className="create-game-form bg-dark text-white rounded d-grid"
                aria-busy={busy}
                onSubmit={(event) =>
                {
                    event.preventDefault();

                    if (!ready || busy)
                    {
                        return;
                    }

                    const form = new FormData(event.currentTarget);
                    const draft = { code: formText(form, "code"), periods: selectedPeriods,
                        pack, spectate: form.get("spectate") === "on" };

                    void preload?.(draft.spectate).catch(() => undefined);

                    void run(async () =>
                    {
                        const code = await create({
                            code: draft.code, periodCount: draft.periods - 1,
                            pack: draft.pack, spectate: draft.spectate,
                        });

                        setDestination({ code, draft });
                    });
                }}
            >
                <div>
                    <label className="form-label" htmlFor="lobby-code">Lobby code</label>
                    <input
                        id="lobby-code"
                        className="form-control text-center"
                        type="text"
                        name="code"
                        defaultValue={defaultCode}
                        placeholder="Choose a lobby code"
                        aria-describedby="lobby-code-help"
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        pattern="[a-zA-Z0-9_\-]+"
                        required
                        maxLength={32}
                        disabled={busy}
                    />
                    <p id="lobby-code-help" className="lobby-hint mt-2">
                        Share with friends. Use letters, numbers, hyphens or underscores.
                    </p>
                </div>
                <PackControl pack={pack} busy={busy} onChange={setPack} />
                <fieldset disabled={busy}>
                    <legend className="form-label fs-5">Game length</legend>
                    <GameLengthControl
                        periods={selectedPeriods}
                        pack={pack}
                        busy={busy}
                        onChange={(length) => setPeriods((current) => ({ ...current, [lengthGroup]: length }))}
                    />
                </fieldset>
                <div className="spectate-option">
                    <div className="form-check form-switch spectate-toggle">
                        <input
                            id="spectate"
                            name="spectate"
                            type="checkbox"
                            role="switch"
                            className="form-check-input"
                            defaultChecked={opening?.spectate}
                            disabled={busy}
                        />
                        <label className="form-check-label" htmlFor="spectate">Spectate</label>
                    </div>
                </div>
                <Alert message={error} />
                <div className="d-grid gap-3 lobby-actions">
                    <Link to="/" className="btn btn-secondary d-flex align-items-center justify-content-center">Back</Link>
                    <button className="btn btn-primary py-3 position-relative" type="submit" disabled={!ready || busy}>
                        <span className={busy ? "opacity-0" : undefined}>Create game</span>
                        {busy && <span className="lobby-submit-spinner spinner-border spinner-border-sm" aria-hidden="true" />}
                    </button>
                </div>
            </form>
        </LobbyCard>
    );
}
