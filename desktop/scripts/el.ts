import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import pkg from "../package.json" with { type: "json" };
import { RELEASE_ID } from "./bundle-ids.ts";

const desktop = path.resolve(import.meta.dir, "..");
const devOut = path.join(desktop, "release-el", "dev");
const ui = path.resolve(desktop, "..", "ui", "dist");

export interface ElBuild {
  out: string;
  identifier: string;
  channel: string;
  test: boolean;
  release: boolean;
}

export const DEV_BUILD: ElBuild = { out: devOut, identifier: `${RELEASE_ID}.dev`, channel: "electron", test: true, release: false };

async function bundle(b: ElBuild, entry: string, naming: string, format: "cjs" | "esm"): Promise<void> {
  const built = await Bun.build({
    entrypoints: [path.join(desktop, "src", entry)],
    outdir: b.out,
    naming,
    target: "node",
    format,
    external: ["electron", "@napi-rs/keyring"],
    sourcemap: b.release ? "none" : "linked",
    minify: b.release,
    define: { KIWI_EL_IDENTIFIER: JSON.stringify(b.identifier), KIWI_EL_CHANNEL: JSON.stringify(b.channel), KIWI_EL_TEST: String(b.test) },
  });
  if (!built.success) throw new AggregateError(built.logs, `el: ${entry} didn't build`);
}

export async function buildEl(b: ElBuild = DEV_BUILD): Promise<string> {
  fs.rmSync(b.out, { recursive: true, force: true });
  await Promise.all([
    bundle(b, "main-el.ts", "main.js", "cjs"),
    bundle(b, "preload-el.ts", "preload.cjs", "cjs"),
    bundle(b, "keys-worker-el.ts", "keys.mjs", "esm"),
    bundle(b, "search-worker-el.ts", "search.mjs", "esm"),
  ]);
  fs.cpSync(path.join(desktop, "assets"), path.join(b.out, "assets"), { recursive: true });
  fs.writeFileSync(path.join(b.out, "package.json"), `${JSON.stringify({ name: "channels", productName: "Channels", version: pkg.version, main: "main.js" }, null, 2)}\n`);
  return b.out;
}

if (import.meta.main) {
  const [command = "dev", ...rest] = process.argv.slice(2);
  if (command === "build") console.log(`el: built ${await buildEl()}`);
  else if (command === "dev") {
    if (!fs.existsSync(path.join(ui, "index.html"))) throw new Error(`el: ${ui} isn't built; run bun run ui:build in the repo root`);
    await buildEl();
    const electron = (await import("electron")).default as unknown as string;
    const env = { ...process.env, KIWI_EL_UI: ui, KIWI_HOME: process.env["KIWI_HOME"] ?? path.join(desktop, "release-el", "kiwi-home") };
    const child = spawn(electron, [devOut, ...rest], { stdio: "inherit", env });
    child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
  } else throw new Error(`el: ${command} isn't a command; use dev or build`);
}
