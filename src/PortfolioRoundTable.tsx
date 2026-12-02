import { netWorthLabel, type portfolioHistory } from "./portfolio-history";
import type { Player } from "./display-types";

export function PortfolioRoundTable({ boundaries, players }: {
    boundaries: ReturnType<typeof portfolioHistory>["boundaries"]; players: Player[];
})
{
    return (
        <div className="visually-hidden">
            <table>
                <caption>Player net worth by round</caption>
                <thead>
                    <tr>
                        <th scope="col">Round</th>
                        {players.map((player) => <th key={player._id} scope="col">{player.name}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {boundaries.map(({ round, worth }) => (
                        <tr key={round}>
                            <th scope="row">{round === 0 ? "Start" : round}</th>
                            {players.map(({ _id }) => (
                                <td key={_id}>{worth[_id] === undefined ? "Unavailable" : netWorthLabel(worth[_id])}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
