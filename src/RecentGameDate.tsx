const gameDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function RecentGameDate({ createdAt }: { createdAt?: number })
{
    if (createdAt === undefined)
    {
        return null;
    }

    const date = new Date(createdAt);

    return (
        <time className="recent-game-date" dateTime={date.toISOString()}>
            Created
            {" "}
            {gameDate.format(date)}
        </time>
    );
}
