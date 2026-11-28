import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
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

export function AchievementCollection({ earned }: { earned: ReadonlySet<string> })
{
    return (
        <section className="card card-green profile-section" aria-labelledby="profile-achievements-title">
            <div className="profile-section-heading">
                <h2 id="profile-achievements-title">Achievements</h2>
                <p>{`${earned.size} of ${achievements.length} earned`}</p>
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
                                            <span className="visually-hidden">{unlocked ? "Earned" : "Locked"}</span>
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

export function AchievementNotifications({ gameId }: { gameId: Id<"games"> })
{
    const notifications = useQuery(api.profile.notifications, { gameId });
    const markSeen = useMutation(api.profile.markSeen);
    const [selected, setSelected] = useState<Achievement>();
    const [paused, setPaused] = useState(false);
    const award = selected ? undefined : notifications?.[0];
    const reward = award && achievements.find(({ id }) => id === award.achievement);
    const awardId = reward ? award?.id : undefined;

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

    useEffect(() =>
    {
        if (!awardId || paused)
        {
            return;
        }

        const timeout = globalThis.setTimeout(() =>
        {
            void markSeen({ awardId }).catch(() => undefined);
        }, 10_000);

        return () => globalThis.clearTimeout(timeout);
    }, [awardId, markSeen, paused]);

    return (
        <>
            {createPortal(
                <div className="achievement-notifications" aria-live="polite">
                    {reward && award && (
                        <div
                            className="achievement-notification"
                            key={award.id}
                            onMouseEnter={() => setPaused(true)}
                            onMouseLeave={() => setPaused(false)}
                            onFocus={() => setPaused(true)}
                            onBlur={() => setPaused(false)}
                        >
                            <button
                                type="button"
                                className="achievement-notification-details"
                                data-bs-toggle="modal"
                                data-bs-target={`#${achievementDialog}`}
                                onClick={() =>
                                {
                                    setSelected(reward);
                                    setPaused(false);
                                    void markSeen({ awardId: award.id }).catch(() => undefined);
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
                                onClick={() =>
                                {
                                    setPaused(false);
                                    void markSeen({ awardId: award.id }).catch(() => undefined);
                                }}
                            />
                        </div>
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
