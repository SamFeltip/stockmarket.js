import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { achievements, type Achievement } from "../shared/achievements";
import { AchievementIcon } from "./AchievementCollection";
import { Modal } from "./shared";

const achievementDialog = "achievement-details";
const mobileAlert = "(max-width: 767.98px)";
const reducedMotion = "(prefers-reduced-motion: reduce)";
const swipeThreshold = 56;
const autoDismissDelay = 5000;
const exitDuration = 220;
const visibleNotificationLimit = 3;

function AchievementToast({ reward, depth, awardId, onDismiss, onOpen }: {
    reward: Achievement;
    depth: number;
    awardId: Id<"playerAchievements">;
    onDismiss: (award: { awardId: Id<"playerAchievements"> }) => Promise<null>;
    onOpen: () => void;
})
{
    const active = depth === 0;
    const [paused, setPaused] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const [offset, setOffset] = useState<[number, number]>([0, 0]);
    const touch = useRef<{ id: number; x: number; y: number; mobile: boolean } | null>(null);
    const moved = useRef(false);

    useEffect(() =>
    {
        if (!active || (paused && !leaving))
        {
            return;
        }

        const timeout = globalThis.setTimeout(() =>
        {
            if (leaving)
            {
                void onDismiss({ awardId }).catch(() =>
                {
                    setOffset([0, 0]);
                    setLeaving(false);
                });
            }
            else
            {
                setLeaving(true);
            }
        }, leaving ? (globalThis.matchMedia(reducedMotion).matches ? 0 : exitDuration) : autoDismissDelay);

        return () => globalThis.clearTimeout(timeout);
    }, [active, awardId, leaving, onDismiss, paused]);

    function beginSwipe(event: ReactPointerEvent<HTMLDivElement>)
    {
        if (event.pointerType === "touch" && event.isPrimary && !leaving)
        {
            touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
                mobile: globalThis.matchMedia(mobileAlert).matches };
            setPaused(true);
        }

        moved.current = false;
    }

    function swipeDistance(event: ReactPointerEvent<HTMLDivElement>)
    {
        const start = touch.current;
        if (start?.id !== event.pointerId)
        {
            return;
        }

        const x = event.clientX - start.x;
        const y = start.y - event.clientY;
        const distance = start.mobile ? y : x;
        const crossAxis = start.mobile ? x : y;

        return { distance: distance > Math.abs(crossAxis) ? distance : 0, x, y, mobile: start.mobile };
    }

    function moveSwipe(event: ReactPointerEvent<HTMLDivElement>)
    {
        const drag = swipeDistance(event);
        if (!drag)
        {
            return;
        }

        if (Math.hypot(drag.x, drag.y) > 10 && !moved.current)
        {
            moved.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
        }

        setOffset(drag.mobile ? [0, -drag.distance] : [drag.distance, 0]);
    }

    function endSwipe(event: ReactPointerEvent<HTMLDivElement>)
    {
        const drag = swipeDistance(event);
        if (!drag)
        {
            return;
        }

        touch.current = null;
        setPaused(false);

        if (event.type !== "pointercancel" && drag.distance >= swipeThreshold)
        {
            moved.current = true;
            setLeaving(true);
        }
        else
        {
            setOffset([0, 0]);
        }
    }

    return (
        <div
            className={`achievement-notification${leaving ? " achievement-notification-leaving" : ""}`}
            data-depth={depth}
            inert={!active}
            aria-hidden={!active}
            style={{ translate: `${offset[0]}px ${offset[1]}px` }}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            onPointerDown={beginSwipe}
            onPointerMove={moveSwipe}
            onPointerUp={endSwipe}
            onPointerCancel={endSwipe}
            onClickCapture={(event) =>
            {
                if (leaving || (moved.current && event.detail > 0))
                {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }}
        >
            <button
                type="button"
                className="achievement-notification-details"
                data-bs-toggle="modal"
                data-bs-target={`#${achievementDialog}`}
                disabled={leaving}
                onClick={() =>
                {
                    onOpen();
                    void onDismiss({ awardId }).catch(() => undefined);
                }}
            >
                <AchievementIcon reward={reward} />
                <span className="achievement-notification-text">
                    <span>Achievement earned</span>
                    <strong>{reward.name}</strong>
                    <span>{reward.description}</span>
                </span>
            </button>
            <button
                type="button"
                className="btn-close btn-close-white"
                aria-label="Dismiss achievement"
                disabled={leaving}
                onClick={() => setLeaving(true)}
            />
        </div>
    );
}

export function AchievementNotifications({ gameId }: { gameId: Id<"games"> })
{
    const notifications = useQuery(api.profile.notifications, { gameId });
    const markSeen = useMutation(api.profile.markSeen);
    const dismiss = useMemo(() => markSeen.withOptimisticUpdate((store, { awardId }) =>
    {
        const pending = store.getQuery(api.profile.notifications, { gameId });
        if (pending)
        {
            store.setQuery(api.profile.notifications, { gameId }, pending.filter(({ id }) => id !== awardId));
        }
    }), [gameId, markSeen]);
    const [selected, setSelected] = useState<Achievement>();
    const visibleAwards = selected ? [] : notifications?.slice(0, visibleNotificationLimit) ?? [];

    useEffect(() =>
    {
        const closeDetails = (event: Event) =>
        {
            if (event.target instanceof HTMLElement && event.target.id === achievementDialog)
            {
                setSelected(undefined);
            }
        };

        document.addEventListener("hidden.bs.modal", closeDetails);

        return () => document.removeEventListener("hidden.bs.modal", closeDetails);
    }, []);

    return (
        <>
            {createPortal(
                <div className="achievement-notifications" aria-live="polite">
                    {visibleAwards.map((award, depth) =>
                    {
                        const reward = achievements.find(({ id }) => id === award.achievement);

                        return reward && (
                            <AchievementToast
                                reward={reward}
                                depth={depth}
                                awardId={award.id}
                                onDismiss={dismiss}
                                onOpen={() => setSelected(reward)}
                                key={award.id}
                            />
                        );
                    })}
                </div>,
                document.body,
            )}
            <Modal id={achievementDialog} title={selected?.name ?? "Achievement"} portal>
                {selected && (
                    <div className="modal-body achievement-modal-body">
                        <AchievementIcon reward={selected} />
                        <p>{selected.description}</p>
                    </div>
                )}
            </Modal>
        </>
    );
}
