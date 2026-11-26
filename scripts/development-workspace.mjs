import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

const web = fileURLToPath(new URL("../", import.meta.url));
const tv = fileURLToPath(new URL("../../stockmarket-tv/", import.meta.url));
const tvVite = fileURLToPath(new URL("../../stockmarket-tv/node_modules/vite/bin/vite.js", import.meta.url));
const webVite = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const { VITE_CONVEX_URL } = loadEnv("development", web, "VITE_");
if (!VITE_CONVEX_URL)
{
    throw new Error("Set VITE_CONVEX_URL in stockmarket-convex/.env.local for the selected dev deployment.");
}

await access(tvVite).catch(() =>
{
    throw new Error("Install the workspace dependencies with npm run setup from the workspace root.");
});

const children = [
    spawn(process.execPath, [webVite, "--host", "0.0.0.0", "--port", "5173", "--strictPort"], {
        cwd: web, stdio: "inherit",
    }),
    spawn(process.execPath, [tvVite, "--host", "0.0.0.0", "--port", "5174", "--strictPort"], {
        cwd: tv, stdio: "inherit", env: {
            ...process.env,
            VITE_CONVEX_URL,
            VITE_PHONE_URL: process.env.VITE_PHONE_URL ?? "http://localhost:5173",
        },
    }),
];

function stop(code)
{
    process.exitCode ??= code;

    for (const child of children)
    {
        child.kill();
    }
}

process.once("SIGINT", () => stop(130));
process.once("SIGTERM", () => stop(143));

for (const child of children)
{
    child.once("exit", (code) => stop(code ?? 1));
    child.once("error", (error) =>
    {
        console.error(error.message);
        stop(1);
    });
}
