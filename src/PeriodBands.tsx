import { usePlotArea, ZIndexLayer } from "recharts";

export function PeriodBands({ rounds }: { rounds: number })
{
    const plot = usePlotArea();
    if (!plot)
    {
        return null;
    }

    const width = plot.width / rounds;

    return (
        <ZIndexLayer zIndex={-110}>
            {Array.from({ length: Math.ceil(rounds / 2) }, (_, index) => (
                <rect key={index} x={plot.x + index * 2 * width} y={plot.y} width={width} height={plot.height} fill="var(--panel-inset, #f3f4f3)" />
            ))}
        </ZIndexLayer>
    );
}
