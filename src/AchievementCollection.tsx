import { achievements, achievementTiers, type Achievement } from "../shared/achievements";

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
