import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { Page } from "playwright-core";

import { startLocalRelay } from "../../scripts/local-relay.ts";
import { daemonHello, daemonStop } from "../src/daemon-client.ts";
import { keyService } from "../src/keys-el.ts";
import { TEST_ID } from "./bundle-ids.ts";
import { firstChannel } from "./el-first-run.ts";
import { elApp, elEnv, elPlaces, isDaemon, killTree, launchEl, quitEl, until, type Driven, type Left } from "./el-drive.ts";

const given = process.argv[2];
const keys = process.argv.includes("--keys");
if (!given) {
  console.error("usage: bun desktop/scripts/el-smoke.ts <Channels.app, an AppImage or a linux-unpacked folder, packed with --kind test> [--keys]");
  process.exit(2);
}

const app = elApp(given);
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "kiwi-el-smoke-"));
const places = elPlaces(root);
const userData = path.join(places.data, "web");
const problems: string[] = [];
const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const service = keyService(TEST_ID, true);

async function check(what: string, run: () => Promise<string | null>): Promise<void> {
  try {
    const wrong = await run();
    if (wrong === null) console.log(`ok    ${what}`);
    else problems.push(`${what}: ${wrong}`);
  } catch (e) {
    problems.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const shows = (page: Page, text: string): Promise<boolean> => page.evaluate((t) => document.body.innerText.includes(t), text).catch(() => false);

function dropKeychain(): void {
  if (process.platform === "darwin") {
    for (let i = 0; i < 10; i++) if (spawnSync("security", ["delete-generic-password", "-s", service], { stdio: "ignore" }).status !== 0) break;
  } else spawnSync("secret-tool", ["clear", "service", service], { stdio: "ignore" });
}

function keychainHas(): boolean {
  if (process.platform === "darwin") return spawnSync("security", ["find-generic-password", "-s", service, "-a", "store-key"], { stdio: "ignore" }).status === 0;
  return spawnSync("secret-tool", ["search", "--all", "service", service], { encoding: "utf8" }).stdout.includes(service);
}

const { relay, port } = await startLocalRelay(fs.mkdtempSync(path.join(root, "relay-")), null, { rateLimits: false });
const env = elEnv(places, { KIWI_EL_RELAY: `http://127.0.0.1:${port}`, ...(keys ? {} : { KIWI_EL_TEST_STORE: "1" }) });
const MESSAGE = "the relay deploy is done, numbers in a minute";
let d: Driven | null = null;
const daemons: Left[] = [];
const quit = async (driven: Driven, what: string): Promise<void> => {
  const q = await quitEl(driven);
  daemons.push(...q.left.filter(isDaemon));
  const stray = q.left.filter((l) => !isDaemon(l));
  if (!q.clean) problems.push(`${what} didn't quit on SIGTERM within 30s`);
  else if (stray.length) problems.push(`${what} left running: ${stray.map((l) => `${l.pid} ${l.command}`).join("; ")}`);
  else console.log(`ok    ${what} quit on SIGTERM, nothing but the kiwi daemon left running`);
};
try {
  if (keys) dropKeychain();
  console.log(`el-smoke: ${app.exe}${keys ? `, with its store sealed by a key in the ${process.platform === "darwin" ? "keychain" : "keyring"} (${service})` : ", on the plain test store"}`);
  d = await launchEl(app, env, userData);
  const page = d.page;

  await check("the page is the app's own, served with a CSP", async () => {
    const got = await page.evaluate(async () => ({ href: location.href, csp: (await fetch(location.href)).headers.get("content-security-policy") }));
    if (!got.href.startsWith("app://")) return `it's ${got.href}`;
    return got.csp?.includes("default-src") ? null : `no CSP header (${String(got.csp)})`;
  });
  await check("window.kiwi answers the page", async () => {
    const got = await page.evaluate(() => (window as unknown as { kiwi: { getDeepLink(): Promise<string | null> } }).kiwi.getDeepLink().then((v) => (v === null ? "null" : String(v))));
    return got === "null" ? null : `it answered ${got}`;
  });
  await check("the page can't navigate away, open windows or reach Node", async () => {
    const before = page.url();
    const opened = await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "about:blank";
      document.body.append(a);
      a.click();
      a.remove();
      return { popup: window.open("about:blank") !== null, node: typeof (window as unknown as { require?: unknown }).require, proc: typeof (window as unknown as { process?: unknown }).process };
    });
    await later(1_000);
    const wrong = [
      page.url() !== before ? `it went to ${page.url()}` : "",
      opened.popup ? "window.open opened a window" : "",
      opened.node !== "undefined" || opened.proc !== "undefined" ? "Node's require or process is in the page" : "",
    ].filter(Boolean);
    return wrong.length ? wrong.join("; ") : null;
  });
  await check("the camera is refused", async () => {
    const got = await page.evaluate(() =>
      navigator.mediaDevices.getUserMedia({ video: true }).then(
        () => "granted",
        (e: unknown) => (e instanceof Error ? e.name : String(e)),
      ),
    );
    return got === "granted" ? "the page got the camera" : null;
  });
  await check("a first channel, two messages sent and shown", async () => {
    await firstChannel(page, [`${MESSAGE} (1)`, `${MESSAGE} (2)`]);
    return null;
  });
  await check("the kiwi daemon the app starts answers on the test KIWI_HOME", async () => {
    const hello = await until("the daemon", 60_000, () => daemonHello(places.kiwiHome, 1_000));
    console.log(`      kiwi ${hello.version}`);
    return null;
  });
  if (keys) await check(`the store key is in the ${process.platform === "darwin" ? "keychain" : "keyring"}`, async () => (keychainHas() ? null : `no store-key item under ${service}`));

  await quit(d, "the app");
  d = null;

  d = await launchEl(app, env, userData, ["--v2"]);
  const again = d.page;
  await check(`relaunched (with --v2): the channel and its messages are still there${keys ? ", the store opened with the same key" : ""}`, async () => {
    await until("the earlier message", 60_000, async () => ((await shows(again, `${MESSAGE} (2)`)) || (await shows(again, "cold")) ? true : null));
    return null;
  });
  await check("--v2 opens the v2 shell", async () => ((await again.evaluate(() => !!document.querySelector('[class*="v2-"]'))) ? null : "no v2 element on the page"));
  await quit(d, "the relaunched app");
  d = null;
} catch (e) {
  problems.push(e instanceof Error ? e.message : String(e));
  if (d) console.error(d.output().slice(-4000));
} finally {
  if (d) await quitEl(d).catch(() => {});
  await daemonStop(places.kiwiHome, 2_000).catch(() => false);
  await later(1_000);
  for (const l of daemons) {
    try {
      process.kill(l.pid, 0);
      problems.push(`the kiwi daemon ${l.pid} didn't stop when asked`);
      killTree(l.pid);
    } catch {
      // Stopped, as asked.
    }
  }
  relay.kill();
  if (keys) dropKeychain();
  await later(500);
  fs.rmSync(root, { recursive: true, force: true });
}

if (problems.length) {
  console.error(`el-smoke: ${problems.length} failed\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("el-smoke: ok");
