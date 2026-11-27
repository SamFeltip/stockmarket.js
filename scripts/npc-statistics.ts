import { roster } from "../packages/npc-engine/src/roster";

export interface Result {
    personality: string;
    heldOut: boolean;
    won: boolean;
    wealth: number;
    cashFraction: number;
    concentration: number;
    passes: number;
    actions: number;
    reversals: number;
    bluffs: number;
    following: number;
    bluffResponses: number;
    latency: number[];
    fallbacks: number;
    seed: number;
}

export function wilsonInterval(rate: number, count: number): number[]
{
    const z2 = 1.96 ** 2;
    const center = (rate + z2 / (2 * count)) / (1 + z2 / count);
    const width
        = (1.96 * Math.sqrt((rate * (1 - rate)) / count + z2 / (4 * count ** 2))) / (1 + z2 / count);

    return [center - width, center + width];
}

export function pairedComparisons(results: readonly Result[])
{
    const benchmark = new Map(results.filter((row) => row.personality === "morgan")
        .map((row) => [row.seed, row.wealth]));

    return roster.filter((entry) => entry.id !== "morgan").flatMap((entry) =>
        [false, true].map((heldOut) =>
        {
            const rows = results.filter((row) => row.personality === entry.id && row.heldOut === heldOut);
            const deltas = rows.map((row) => row.wealth - benchmark.get(row.seed)!);
            const mean = deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
            const error = 1.96 * Math.sqrt(
                deltas.reduce((sum, value) => sum + (value - mean) ** 2, 0) / deltas.length ** 2,
            );

            return {
                personality: entry.id,
                heldOut,
                comparison: "wealth minus Morgan",
                seeds: deltas.length,
                averageWealthDifference: mean,
                interval95: [mean - error, mean + error],
            };
        }),
    );
}

export function felixProxyBreakdown(results: readonly Result[])
{
    return ["loyal", "following", "random-legal"].map((proxy, style) =>
    {
        const rows = results.filter(
            (row) =>
                row.personality === "felix"
                && row.seed % 3 === style,
        );
        const mean = (function_: (row: Result) => number) =>
            rows.reduce((sum, row) => sum + function_(row), 0) / rows.length;

        return {
            proxy,
            games: rows.length,
            winRate: mean((row) => Number(row.won)),
            averageWealth: mean((row) => row.wealth),
            bluffsPerGame: mean((row) => row.bluffs),
            followingPerGame: mean((row) => row.following),
            responsesPerBluff:
                rows.reduce((sum, row) => sum + row.bluffResponses, 0)
                / Math.max(
                    1,
                    rows.reduce((sum, row) => sum + row.bluffs, 0),
                ),
        };
    });
}
