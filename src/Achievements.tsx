import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { achievements, achievementTiers, type Achievement } from "../shared/achievements";
import { Modal } from "./shared";

export function AchievementIcon({ reward }: { reward: Achievement })
{
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="achievement-icon"
        >
            <path d={reward.icon} />
        </svg>
    );
}

export function AchievementCollection({ earned, pending }: { earned: ReadonlySet<string>; pending: boolean })
{
    return (
        <section className="card card-green profile-section" aria-labelledby="profile-achievements-title">
            <div className="profile-section-heading">
                <h2 id="profile-achievements-title">Achievements</h2>
                <p>{pending ? "Checking…" : `${earned.size} of ${achievements.length} earned`}</p>
            </div>
            {achievementTiers.map(({ name, rewards }, index) => (
                <div key={name} className="achievement-tier">
                    <h3 id={`achievement-tier-${index}`}>{name}</h3>
                    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Focus lets keyboard users scroll each row. */}
                    <div className="achievement-scroll" role="region" aria-labelledby={`achievement-tier-${index}`} tabIndex={0}>
                        <ul className="achievement-list list-unstyled">
                            {rewards.map((reward) =>
                            {
                                const unlocked = earned.has(reward.id);

                                return (
                                    <li key={reward.id} className={`achievement-tile${unlocked ? " achievement-tile-earned" : ""}`}>
                                        <AchievementIcon reward={reward} />
                                        <div>
                                            <strong>{reward.name}</strong>
                                            <p>{reward.description}</p>
                                            {(unlocked || !pending) && (
                                                <span className="visually-hidden">{unlocked ? "Earned" : "Locked"}</span>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
            ))}
        </section>
    );
}

const achievementDialog = "achievement-details";
const mobileAlert = "(max-width: 767.98px)";
const swipeThreshold = 56;
const exitDuration = 220;

function AchievementToast({ reward, awardId, onOpen }: {
    reward: Achievement; awardId: Id<"playerAchievements">; onOpen: () => void;
})
{
    const markSeen = useMutation(api.profile.markSeen);
    const [paused, setPaused] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const [offset, setOffset] = useState<[number, number]>([0, 0]);
    const touch = useRef<{ id: number; x: number; y: number; mobile: boolean } | null>(null);
    const moved = useRef(false);

    useEffect(() =>
    {
        if (paused && !leaving)
        {
            return;
        }

        const timeout = globalThis.setTimeout(() =>
        {
            if (leaving)
            {
                void markSeen({ awardId }).catch(() =>
                {
                    setOffset([0, 0]);
                    setLeaving(false);
                });
            }
            else
            {
                setLeaving(true);
            }
        }, leaving ? exitDuration : 10_000);

        return () => globalThis.clearTimeout(timeout);
    }, [awardId, leaving, markSeen, paused]);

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
                    void markSeen({ awardId }).catch(() => undefined);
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
    const [selected, setSelected] = useState<Achievement>();
    const award = selected ? undefined : notifications?.[0];
    const reward = award && achievements.find(({ id }) => id === award.achievement);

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
                    {reward && award && (
                        <AchievementToast
                            reward={reward}
                            awardId={award.id}
                            onOpen={() => setSelected(reward)}
                            key={award.id}
                        />
                    )}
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
