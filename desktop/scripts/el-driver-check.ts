import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { RELEASE_ID, TEST_ID } from "./bundle-ids.ts";
import { buildEl } from "./el.ts";

export const TEST_MARKS = ["KIWI_EL_DATA", "KIWI_EL_UI", "KIWI_EL_TEST_STORE", "KIWI_EL_RELAY", "KIWI_EL_UPDATES", "KIWI_EL_UPDATE_KEY"];

export const marksIn = (code: string): string[] => TEST_MARKS.filter((m) => code.includes(m));

const desktop = path.resolve(import.meta.dir, "..");
const asar = createRequire(createRequire(createRequire(path.join(desktop, "package.json")).resolve("electron-builder")).resolve("app-builder-lib/package.json"))("@electron/asar") as {
  extractFile(archive: string, file: string): Buffer;
};

function asarOf(given: string, tmp: string): string {
  const at = path.resolve(given);
  if (at.endsWith(".app")) return path.join(at, "Contents", "Resources", "app.asar");
  if (at.endsWith(".zip")) {
    execFileSync("ditto", ["-x", "-k", at, tmp]);
    return path.join(tmp, "Channels.app", "Contents", "Resources", "app.asar");
  }
  if (at.endsWith(".AppImage")) {
    fs.chmodSync(at, 0o755);
    execFileSync(at, ["--appimage-extract", "resources/app.asar"], { cwd: tmp, stdio: "ignore" });
    return path.join(tmp, "squashfs-root", "resources", "app.asar");
  }
  return path.join(at, "resources", "app.asar");
}

function read(given: string): { main: string; id: string | null } {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "el-driver-check-"));
  try {
    const archive = asarOf(given, tmp);
    const main = asar.extractFile(archive, "main.js").toString("utf8");
    const resources = path.dirname(archive);
    const version = path.join(resources, "version.json");
    const id = fs.existsSync(version) ? ((JSON.parse(fs.readFileSync(version, "utf8")) as { identifier?: string }).identifier ?? null) : null;
    return { main, id };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--test");
  const test = at >= 0 ? args[at + 1] : undefined;
  const bundles = args.includes("--bundles");
  const releases = args.filter((a, i) => i !== at && i !== at + 1 && a !== "--bundles");
  if (!releases.length && !test && !bundles) {
    console.error("usage: bun desktop/scripts/el-driver-check.ts [RELEASE_APP_OR_ARCHIVE...] [--bundles] [--test TEST_APP_OR_ARCHIVE]");
    process.exit(2);
  }
  const problems: string[] = [];
  if (test) {
    const t = read(test);
    const missing = TEST_MARKS.filter((m) => !t.main.includes(m));
    if (missing.length) problems.push(`${path.basename(test)}: the test build lacks ${missing.join(", ")}, so this check can't tell a release build from it`);
    else console.log(`${path.basename(test)}: the test build reads ${TEST_MARKS.join(", ")}`);
    if (t.id !== TEST_ID) problems.push(`${path.basename(test)}: the test build is ${String(t.id)}, not ${TEST_ID}`);
  }
  if (bundles) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "el-driver-bundle-"));
    try {
      await buildEl({ out, identifier: RELEASE_ID, channel: "stable", test: false, release: true });
      const files = fs.readdirSync(out).filter((f) => /\.(m?js|cjs)$/.test(f));
      for (const f of files) {
        const marks = marksIn(fs.readFileSync(path.join(out, f), "utf8"));
        if (marks.length) problems.push(`the release bundle's ${f} reads ${marks.join(", ")}`);
      }
      if (!problems.length) console.log(`release bundles (${files.join(", ")}): no test hooks`);
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  }
  for (const r of releases) {
    const got = read(r);
    const marks = marksIn(got.main);
    if (marks.length) problems.push(`${path.basename(r)}: a release build that reads ${marks.join(", ")}`);
    else console.log(`${path.basename(r)}: no test hooks (no relay, data, store, UI or update override)`);
    if (got.id !== RELEASE_ID) problems.push(`${path.basename(r)}: the release build is ${String(got.id)}, not ${RELEASE_ID}`);
  }
  if (problems.length) {
    console.error(`el-driver-check: ${problems.join("\n")}`);
    process.exit(1);
  }
}
