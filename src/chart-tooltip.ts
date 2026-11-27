export function chartTooltipStyle(height: number)
{
    return {
        background: "white", color: "#17251c", border: "1px solid #adb5aa", padding: "0.4rem",
        fontSize: "0.8rem", maxWidth: "min(12rem, 55vw)", whiteSpace: "normal",
        maxHeight: Math.max(36, height - 12), overflowY: "auto", overscrollBehavior: "contain",
    } as const;
}
