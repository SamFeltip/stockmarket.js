import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import * as convexReact from "convex/react";
import { MemoryRouter } from "react-router-dom";
import type { Id } from "../convex/_generated/dataModel";
import { Home } from "../src/Pages";
import { readRecentGames, rememberRecentGame } from "../src/recent-games";

vi.mock("convex/react", async (importOriginal) => ({
    ...await importOriginal<typeof convexReact>(),
    useQuery: vi.fn(),
}));

const userId = "current-user" as Id<"users">;
const otherUserId = "other-user" as Id<"users">;

beforeEach(() =>
{
    const entries = new Map<string, string>();

    vi.stubGlobal("localStorage", {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => entries.set(key, value),
    });
});

afterEach(() =>
{
    vi.unstubAllGlobals();
    vi.mocked(convexReact.useQuery).mockReset();
});

it("keeps the full local history per account and updates the view when a game is reopened", () =>
{
    for (let index = 1; index <= 13; index += 1)
    {
        rememberRecentGame(userId, { code: `lobby-${index}`, view: "play" });
    }

    rememberRecentGame(userId, { code: "lobby-3", view: "spectate" });

    const recent = readRecentGames(userId);

    expect(recent).toHaveLength(13);
    expect(recent.slice(0, 3)).toEqual([
        { code: "lobby-3", view: "spectate" },
        { code: "lobby-13", view: "play" },
        { code: "lobby-12", view: "play" },
    ]);
    expect(recent.filter(({ code }) => code === "lobby-3")).toHaveLength(1);
    expect(recent.some(({ code }) => code === "lobby-1")).toBe(true);
    expect(readRecentGames(otherUserId)).toEqual([]);
});

it("links to saved player and display routes and labels their creation dates on home", () =>
{
    rememberRecentGame(userId, { code: "fourth-lobby", view: "play" });
    rememberRecentGame(userId, { code: "third-lobby", view: "play" });
    rememberRecentGame(userId, { code: "player-lobby", view: "play" });
    rememberRecentGame(userId, { code: "display-lobby", view: "spectate" });

    const createdAt = Date.UTC(2026, 10, 10, 12);

    vi.mocked(convexReact.useQuery).mockReturnValue([
        { code: "player-lobby", status: "playing", createdAt },
        { code: "display-lobby", status: "finished", createdAt },
    ]);

    const home = renderToStaticMarkup(
        <MemoryRouter>
            <Home user={{ _id: userId, name: "Player", profileRoot: "/profile.webp" }} />
        </MemoryRouter>,
    );

    expect(home).toContain("Recent games");
    expect(home).toContain("href=\"/player\"");
    expect(home).toContain("THIRD-LOBBY");
    expect(home).not.toContain("FOURTH-LOBBY");
    expect(home).toMatch(/href="\/games\/show\/player-lobby"[^>]*>PLAYER-LOBBY<time[^>]*>Created 10 Nov 2026<\/time><\/a>/);
    expect(home).toMatch(/href="\/spectate\/display-lobby"[^>]*>DISPLAY-LOBBY<time[^>]*>Created 10 Nov 2026<\/time><\/a>/);
});

it("ignores malformed storage and tolerates blocked storage", () =>
{
    const key = `stockmarket-web:recent-games:v1:${userId}`;

    globalThis.localStorage.setItem(key, "invalid json");
    expect(readRecentGames(userId)).toEqual([]);

    globalThis.localStorage.setItem(key, JSON.stringify([
        null,
        { code: "fake/path", view: "play" },
        { code: "no-view" },
        { code: "valid", view: "spectate" },
    ]));
    expect(readRecentGames(userId)).toEqual([{ code: "valid", view: "spectate" }]);

    vi.stubGlobal("localStorage", undefined);
    expect(() => rememberRecentGame(userId, { code: "valid", view: "spectate" })).not.toThrow();
});
