import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { Page } from "playwright-core";

import { compareVersions } from "@kiwi/core/versions.ts";
import { startLocalRelay } from "../../scripts/local-relay.ts";
import { daemonStop } from "../src/daemon-client.ts";
import { swapAsset, swapScript } from "../src/update-asset.ts";
import { elEnv, elPlaces, isDaemon, killTree, launchEl, quitEl, until, type Driven, type Left } from "./el-drive.ts";
import { throwawayKey } from "../../test/minisign-sign.ts";
import { firstChannel } from "./el-first-run.ts";

const [fromFile, toFile] = process.argv.slice(2).map((f) => path.resolve(f));
if (!fromFile || !toFile) {
  console.error("usage: bun desktop/scripts/el-update-rehearsal.ts <Channels-<v(n)>-mac-arm64.zip | …-linux-x86_64.AppImage> <the same for v(n+1)>, both packed with --kind test");
  process.exit(2);
}
const mac = process.platform === "darwin";
const signed = process.env["EL_SIGNED"] === "1";
const versionOf = (file: string): string => {
  const v = /^Channels-(\d+\.\d+\.\d+)-/.exec(path.basename(file))?.[1];
  if (!v) throw new Error(`el-update-rehearsal: ${path.basename(file)} isn't named Channels-<version>-…`);
  return v;
};
const from = versionOf(fromFile);
const to = versionOf(toFile);
if (compareVersions(to, from) <= 0) throw new Error(`el-update-rehearsal: ${to} isn't newer than ${from}`);
const appImage = mac ? undefined : "Channels.AppImage";
const asset = swapAsset(to, process.platform, process.arch, appImage);
if (path.basename(toFile) !== asset) throw new Error(`el-update-rehearsal: the updater asks for ${String(asset)}, and the update is ${path.basename(toFile)}`);

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const sha = (file: string): string => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "kiwi-el-update-"));
const places = elPlaces(root);
const userData = path.join(places.data, "web");
const apps = path.join(root, "Applications");
fs.mkdirSync(apps);
const installed = path.join(apps, mac ? "Channels.app" : "Channels.AppImage");
const exe = mac ? path.join(installed, "Contents", "MacOS", "Channels") : installed;
const versionJson = (): string | null => {
  if (!mac) return null;
  try {
    return (JSON.parse(fs.readFileSync(path.join(installed, "Contents", "Resources", "version.json"), "utf8")) as { version?: string }).version ?? null;
  } catch {
    // No bundle there right now (mid-swap).
    return null;
  }
};
const installedVersion = (): string | null => (mac ? versionJson() : sha(installed) === sha(toFile) ? to : sha(installed) === sha(fromFile) ? from : "neither");

const signer = throwawayKey();
const served: string[] = [];
const tag = `v${to}`;
const sums = `${sha(toFile)}  ${asset}\n`;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    served.push(url.pathname);
    if (url.pathname === "/releases/latest") return new Response(null, { status: 302, headers: { location: `${base}/releases/tag/${tag}` } });
    const file = url.pathname.startsWith(`/releases/download/${tag}/`) ? url.pathname.slice(`/releases/download/${tag}/`.length) : null;
    if (file === "SHA256SUMS") return new Response(sums);
    if (file === "SHA256SUMS.minisig") return new Response(signer.sign(new TextEncoder().encode(sums), `Channels ${to}`));
    if (file === asset) return new Response(Bun.file(toFile));
    return new Response("not here", { status: 404 });
  },
});
const base = `http://127.0.0.1:${server.port}`;

type UpdateView = { state: string; version?: string };
const checkUpdate = (page: Page): Promise<UpdateView> => page.evaluate(() => (window as unknown as { kiwi: { checkUpdate(): Promise<UpdateView> } }).kiwi.checkUpdate());

const problems: string[] = [];
const daemons: Left[] = [];
let d: Driven | null = null;
const MESSAGE = `written on ${from}, read on ${to}`;
const { relay, port } = await startLocalRelay(fs.mkdtempSync(path.join(root, "relay-")), null, { rateLimits: false });
const env = elEnv(places, {
  KIWI_EL_TEST_STORE: "1",
  KIWI_EL_RELAY: `http://127.0.0.1:${port}`,
  KIWI_EL_UPDATES: base,
  KIWI_EL_UPDATE_KEY: signer.publicKey,
  ...(mac ? {} : { APPIMAGE_EXTRACT_AND_RUN: "1" }),
});
const quit = async (driven: Driven, what: string): Promise<void> => {
  const q = await quitEl(driven, 60_000);
  daemons.push(...q.left.filter(isDaemon));
  if (!q.clean) problems.push(`${what} didn't quit within 60s`);
};

try {
  if (mac) execFileSync("ditto", ["-x", "-k", fromFile, apps]);
  else {
    fs.copyFileSync(fromFile, installed);
    fs.chmodSync(installed, 0o755);
  }
  console.log(`installed Channels ${from} at ${installed}; the update is ${to}, served from ${base} with its SHA256SUMS signed by a key only test builds accept`);

  d = await launchEl({ exe, bundle: installed }, env, userData);
  await firstChannel(d.page, [MESSAGE]);
  console.log(`${from}: a channel and a message in its store`);

  const first = await checkUpdate(d.page);
  if (first.state !== "downloading") throw new Error(`the update check answered ${JSON.stringify(first)}, not downloading ${to}`);
  const settled = await until(`the download of ${to}`, 300_000, async () => {
    const s = await checkUpdate(d!.page);
    return s.state === "downloading" ? null : s;
  });
  if (!served.includes(`/releases/download/${tag}/${asset}`)) problems.push(`the updater never asked for ${asset}: ${served.join(", ")}`);
  const want = mac && !signed ? "available" : "ready";
  if (settled.state !== want) problems.push(`the updater ended ${JSON.stringify(settled)}, not ${want}${mac && !signed ? " (an unsigned build must refuse an update it can't check)" : ""}`);
  else
    console.log(
      mac && !signed
        ? `${from} downloaded ${to}, checked its SHA256SUMS, and refused it: not signed with a Developer ID like the installed app`
        : `${from} downloaded ${to}, checked its SHA256SUMS${mac ? " and its signature" : " and the minisign signature on them"}, and staged it`,
    );

  await quit(d, `Channels ${from}`);
  d = null;
  if (mac && !signed) {
    if (versionJson() !== from) problems.push(`the refused update went in anyway: the app is ${String(versionJson())}`);
    const stage = fs.mkdtempSync(path.join(root, "kiwi-update-"));
    execFileSync("ditto", ["-x", "-k", toFile, stage]);
    const waiting = spawn("sleep", ["60"], { stdio: "ignore" });
    const marker = path.join(root, "update-failed");
    const script = path.join(stage, "swap.sh");
    fs.writeFileSync(script, swapScript({ pid: waiting.pid ?? 0, target: installed, next: path.join(stage, "Channels.app"), dir: stage, marker, version: to, relaunch: false }));
    const swap = spawn("/bin/sh", [script], { stdio: "ignore" });
    const done = new Promise<number | null>((r) => swap.on("exit", r));
    waiting.kill();
    if ((await done) !== 0 || fs.existsSync(marker)) problems.push("the updater's swap script failed");
    else console.log("the updater's own swap script put the update in place, as it does for a signed one");
  }
  await until(`the installed app to be ${to}`, 60_000, () => (installedVersion() === to ? true : null));
  if (mac && fs.readdirSync(apps).some((n) => n.startsWith("Channels.app.old-"))) problems.push("the old app is still beside the new one");
  console.log(`installed: Channels ${to}, at the same path`);

  d = await launchEl({ exe, bundle: installed }, env, userData);
  const page = d.page;
  await until(`the message written on ${from}`, 60_000, async () => ((await page.evaluate((t) => document.body.innerText.includes(t), MESSAGE)) ? true : null));
  console.log(`${to} opened the store ${from} wrote, with its channel and message`);
  const after = await checkUpdate(page);
  if (after.state !== "current") problems.push(`${to} still sees an update: ${JSON.stringify(after)}`);
  else console.log(`${to} finds itself current`);
  await quit(d, `Channels ${to}`);
  d = null;
} catch (e) {
  problems.push(e instanceof Error ? e.message : String(e));
  if (d) console.error(d.output().slice(-4000));
} finally {
  if (d) await quitEl(d).catch(() => {});
  await daemonStop(places.kiwiHome, 2_000).catch(() => false);
  await later(1_000);
  for (const l of daemons) killTree(l.pid);
  relay.kill();
  void server.stop(true);
  fs.rmSync(root, { recursive: true, force: true });
}

if (problems.length) {
  console.error(`el-update-rehearsal: ${problems.length} failed\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`el-update-rehearsal: ${from} → ${to} ok`);
