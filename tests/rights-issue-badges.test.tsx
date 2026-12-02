import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { api } from "../convex/_generated/api";
import { packIds } from "../shared/packs";
import { RightsIssue } from "../src/RightsIssue";
import { websiteBoard } from "../src/spectator/presentation";
import { fixture } from "./rights-issue-setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const testPack = it.each(packIds);

testPack("shows current company badges before and after a %s Rights Issue purchase", async (pack) =>
{
    const { t, bob, lee, pat, board, command, insightId } = await fixture(pack);
    const { stockKey } = command;
    const company = board.stocks.find((stock) => stock.key === stockKey)!.name;
    const quote = board.game.prices.find((price) => price.stockKey === stockKey)!.value;
    const cash = 10_000 * Math.max(1, quote);

    await t.run(async (context) =>
    {
        await context.db.patch(board.player._id, { cash, holdings: [{ stockKey, quantity: 90_000 }],
            directorSince: [{ stockKey, order: 0 }] });
        await context.db.patch(board.players[0]._id, { holdings: [{ stockKey, quantity: 50_000 }],
            directorSince: [{ stockKey, order: 1 }] });
    });
    await bob.mutation(api.rightsIssue.activate, command);

    const assertBadges = async (buyerRole: "Director" | "Chairman") =>
    {
        const promoted = buyerRole === "Chairman";
        for (const client of [bob, lee, pat])
        {
            const current = await client.query(api.board.get, { code: "test" });
            const html = renderToStaticMarkup(<RightsIssue board={current} playerId={current.player._id} />);

            expect(html).toMatch(new RegExp(`alt="bob"[^>]*><img class="company-role-badge"[^>]*alt="${buyerRole}"`));
            expect(html.match(/alt="Director"/g)).toHaveLength(1);
            expect(html.match(/alt="Chairman"/g) ?? []).toHaveLength(promoted ? 1 : 0);

            if (promoted)
            {
                expect(html).toMatch(/alt="sam"[^>]*><img class="company-role-badge"[^>]*alt="Director"/);
            }
        }

        const publicBoard = (await t.query(api.tv.board, { code: "test" }))!;
        const html = renderToStaticMarkup(<RightsIssue board={websiteBoard(publicBoard)} spectator />);
        const tables = html.match(/<table class="portfolio-table">.*?<\/table>/g) ?? [];

        expect(tables).toHaveLength(2);

        for (const table of tables)
        {
            const rows = table.match(/<tr[^>]*>.*?<\/tr>/g) ?? [];

            expect(rows.find((row) => row.includes(">bob</span>")))
                .toContain(`alt="${buyerRole} of ${company}"`);
            expect(rows.find((row) => row.includes(">sam</span>"))?.includes(`alt="Director of ${company}"`))
                .toBe(promoted);
        }
    };

    await assertBadges("Director");
    await bob.mutation(api.rightsIssue.decide, { code: "test", insightId, expectedIndex: 0, quantity: 10_000 });
    await assertBadges("Chairman");
});
