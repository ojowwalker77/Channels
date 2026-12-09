import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { chromium, type Browser, type Page } from "playwright-core";

export interface ElApp {
  exe: string;
  bundle: string;
}

export function elApp(given: string): ElApp {
  const at = path.resolve(given);
  if (at.endsWith(".app")) return { exe: path.join(at, "Contents", "MacOS", "Channels"), bundle: at };
  if (fs.statSync(at).isDirectory()) return { exe: path.join(at, process.platform === "win32" ? "Channels.exe" : "channels"), bundle: at };
  return { exe: at, bundle: at };
}

export interface ElPlaces {
  root: string;
  data: string;
  kiwiHome: string;
}

export function elPlaces(root: string): ElPlaces {
  const places = { root, data: path.join(root, "data"), kiwiHome: path.join(root, ".kiwi") };
  for (const dir of [places.data, places.kiwiHome, path.join(root, "zdotdir"), path.join(root, "install")]) fs.mkdirSync(dir, { recursive: true });
  return places;
}

export function elEnv(places: ElPlaces, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const keep = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("KIWI_") && !k.startsWith("ELECTRON_") && k !== "NODE_OPTIONS"));
  return {
    ...keep,
    KIWI_EL_DATA: places.data,
    KIWI_HOME: places.kiwiHome,
    KIWI_INSTALL: path.join(places.root, "install"),
    ZDOTDIR: path.join(places.root, "zdotdir"),
    TMPDIR: places.root,
    ...extra,
  };
}

export interface Driven {
  child: ChildProcess;
  browser: Browser;
  page: Page;
  live: () => Promise<Page>;
  output: () => string;
  bundle: string;
  data: string;
  since: number;
}

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function until<T>(what: string, ms: number, probe: () => Promise<T | null> | T | null): Promise<T> {
  const end = Date.now() + ms;
  let last: unknown = null;
  for (;;) {
    try {
      const got = await probe();
      if (got !== null) return got;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`${what}: nothing after ${ms / 1000}s${last ? ` (last: ${last instanceof Error ? last.message : String(last)})` : ""}`);
    await later(200);
  }
}

const portFile = (userData: string): number | null => {
  try {
    const port = Number(fs.readFileSync(path.join(userData, "DevToolsActivePort"), "utf8").split("\n")[0]);
    return Number.isInteger(port) && port > 0 ? port : null;
  } catch {
    // Chromium hasn't written it yet.
    return null;
  }
};

export async function launchEl(app: ElApp, env: NodeJS.ProcessEnv, userData: string, args: string[] = []): Promise<Driven> {
  const since = Date.now() - 1_000;
  fs.rmSync(path.join(userData, "DevToolsActivePort"), { force: true });
  const child = spawn(app.exe, ["--remote-debugging-port=0", "--remote-allow-origins=*", ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  const keep = (b: Buffer) => void (out = (out + b.toString("utf8")).slice(-64_000));
  child.stdout?.on("data", keep);
  child.stderr?.on("data", keep);
  try {
    const port = await until("the app's DevTools port", 60_000, () => {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`the app ended (${child.exitCode ?? child.signalCode}) before it opened its DevTools port:\n${out.slice(-3000)}`);
      return portFile(userData);
    });
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const live = () =>
      until(
        "the app's page",
        60_000,
        () =>
          browser
            .contexts()
            .flatMap((c) => c.pages())
            .find((p) => !p.isClosed() && p.url().startsWith("app:")) ?? null,
      );
    const page = await live();
    return { child, browser, page, live, output: () => out, bundle: app.bundle, data: path.dirname(userData), since };
  } catch (e) {
    killTree(child.pid);
    throw e;
  }
}

export function treeOf(root: number): number[] {
  const all = [root];
  for (let i = 0; i < all.length; i++) {
    const kids = spawnSync("pgrep", ["-P", String(all[i])], { encoding: "utf8" })
      .stdout.split("\n")
      .filter(Boolean)
      .map(Number);
    all.push(...kids);
  }
  return all;
}

export function killTree(pid: number | undefined): void {
  if (!pid) return;
  for (const p of treeOf(pid).reverse()) {
    try {
      process.kill(p, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
}

export interface Left {
  pid: number;
  command: string;
}

const commandOf = (pid: number): string => spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout.trim();

export const isDaemon = (l: Left): boolean => / daemon( |$)/.test(l.command);

export const mainOf = (tree: readonly Left[]): number | null => tree.filter((l) => l.command.includes("--remote-debugging-port=") && !l.command.includes("--type=")).at(-1)?.pid ?? null;

const REPORTS = path.join(os.homedir(), "Library", "Logs", "DiagnosticReports");

export function crashesSince(d: Pick<Driven, "since" | "data">): string[] {
  const newer = (dir: string, keep: (name: string) => boolean): string[] => {
    try {
      return fs
        .readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((n) => keep(path.basename(n)))
        .map((n) => path.join(dir, n))
        .filter((f) => fs.statSync(f).mtimeMs >= d.since);
    } catch {
      // No such folder: nothing crashed into it.
      return [];
    }
  };
  return [...(process.platform === "darwin" ? newer(REPORTS, (n) => /^(Channels|Electron)[- ].*\.ips$/.test(n)) : []), ...newer(path.join(d.data, "crashes"), (n) => n.endsWith(".dmp"))];
}

export interface Quit {
  clean: boolean;
  how: "Browser.close" | "SIGTERM";
  left: Left[];
  crashes: string[];
}

export async function quitEl(d: Driven, ms = 30_000): Promise<Quit> {
  const tree = d.child.pid ? treeOf(d.child.pid) : [];
  const main = mainOf(tree.map((pid) => ({ pid, command: commandOf(pid) })));
  const ended = new Promise<void>((r) => (d.child.exitCode !== null || d.child.signalCode !== null ? r() : d.child.once("exit", () => r())));
  const asked = await d.browser
    .newBrowserCDPSession()
    .then((cdp) => cdp.send("Browser.close"))
    .then(() => true)
    .catch(() => false);
  let how: Quit["how"] = "Browser.close";
  let clean = asked && (await Promise.race([ended.then(() => true), later(ms / 2).then(() => false)]));
  if (!clean) {
    how = "SIGTERM";
    if (main) process.kill(main, "SIGTERM");
    else d.child.kill("SIGTERM");
    clean = await Promise.race([ended.then(() => true), later(ms / 2).then(() => false)]);
  }
  await d.browser.close().catch(() => {});
  await later(2_000);
  const strays = d.bundle ? spawnSync("pgrep", ["-f", d.bundle], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map(Number) : [];
  const left = [...new Set([...tree, ...strays])]
    .filter((p) => {
      try {
        process.kill(p, 0);
        return true;
      } catch {
        return false;
      }
    })
    .map((pid) => ({ pid, command: commandOf(pid) }));
  if (!clean) killTree(d.child.pid);
  for (const l of left) if (!isDaemon(l)) killTree(l.pid);
  return { clean, how, left, crashes: crashesSince(d) };
}
