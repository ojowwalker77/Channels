import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { stampFor } from "../desktop/src/search-feed.ts";
import { SearchIndex } from "../desktop/src/search-index.ts";
import { bunSql } from "../desktop/src/sqlite-bun.ts";
import { nodeSql } from "../desktop/src/sqlite-node.ts";
import { inTransaction, sql, useSql, type Sql } from "../desktop/src/sqlite.ts";

const dir = mkdtempSync(join(tmpdir(), "kiwi-sqlite-"));
afterAll(() => {
  useSql(bunSql);
  rmSync(dir, { recursive: true, force: true });
});

const rows = [
  { seq: 1, text: "the archive moved to the new disk", from: "jow", room: "room-a", at: 1 },
  { seq: 2, text: "nothing about it here", from: "win", room: "room-a", at: 2 },
  { seq: 3, text: "Café ARCHIVE notes", from: "win", room: "room-b", at: 3 },
];

function written(): Uint8Array<ArrayBuffer> {
  const index = SearchIndex.empty();
  index.setStamp(stampFor({ base: null, from: 1, through: 3 }));
  index.put(rows);
  const bytes = new Uint8Array(index.bytes());
  index.close();
  return bytes;
}

describe.each([
  ["bun:sqlite", bunSql],
  ["node:sqlite", nodeSql],
] as [string, Sql][])("the search index on %s", (_, engine) => {
  test("finds, folds diacritics, keeps to its rooms and round-trips through its bytes", () => {
    useSql(engine);
    const index = SearchIndex.from(written());
    expect(index).not.toBeNull();
    expect(index?.search("archive", ["room-a"], 10).map((h) => h.seq)).toEqual([1]);
    expect(index?.search("cafe", ["room-a", "room-b"], 10).map((h) => h.seq)).toEqual([3]);
    expect(index?.count()).toBe(3);
  });

  test("a failed transaction leaves nothing behind", () => {
    useSql(engine);
    const db = sql().open();
    db.exec("CREATE TABLE t (n INTEGER PRIMARY KEY)");
    expect(() =>
      inTransaction(db, () => {
        db.prepare("INSERT INTO t (n) VALUES (?)").run(1);
        db.prepare("INSERT INTO t (n) VALUES (?)").run(1);
      }),
    ).toThrow();
    expect(db.prepare("SELECT COUNT(*) AS n FROM t").get<{ n: number }>()?.n).toBe(0);
    expect(db.prepare("SELECT n FROM t WHERE n = ?").get(7)).toBeNull();
    db.close();
  });
});

const electron = join(import.meta.dir, "..", "desktop", "node_modules", "electron", "dist");
const electronBin = existsSync(join(electron, "..", "path.txt")) ? join(electron, readFileSync(join(electron, "..", "path.txt"), "utf8").trim()) : null;
const node = electronBin && existsSync(electronBin) ? { bin: electronBin, env: { ELECTRON_RUN_AS_NODE: "1" } } : Bun.which("node") ? { bin: Bun.which("node") as string, env: {} } : null;

test.if(!!node)("an index Bun wrote opens under Node, and the one Node writes back opens under Bun", async () => {
  useSql(bunSql);
  const built = await Bun.build({ entrypoints: [join(import.meta.dir, "fixtures", "sqlite-cross.ts")], outdir: dir, naming: "cross.mjs", target: "node", format: "esm" });
  expect(built.success).toBe(true);
  const from = join(dir, "bun.idx");
  const to = join(dir, "node.idx");
  writeFileSync(from, written());
  const run = spawnSync(node?.bin ?? "node", [join(dir, "cross.mjs"), from, to], { env: { ...process.env, ...node?.env }, encoding: "utf8" });
  expect(run.status).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({ found: [1], count: 4 });
  const back = SearchIndex.from(new Uint8Array(readFileSync(to)));
  expect(back?.search("archive", ["room-a"], 10).map((h) => h.seq)).toEqual([9, 1]);
  expect(back?.count()).toBe(4);
});

test.if(!!node)("search runs in a worker_threads Worker on node:sqlite, as in the Electron build", async () => {
  const built = await Promise.all([
    Bun.build({ entrypoints: [join(import.meta.dir, "..", "desktop", "src", "search-worker-el.ts")], outdir: dir, naming: "search.mjs", target: "node", format: "esm" }),
    Bun.build({ entrypoints: [join(import.meta.dir, "fixtures", "search-node.ts")], outdir: dir, naming: "search-node.mjs", target: "node", format: "esm" }),
  ]);
  expect(built.every((b) => b.success)).toBe(true);
  const run = spawnSync(node?.bin ?? "node", [join(dir, "search-node.mjs"), join(dir, "search.mjs"), join(dir, "node-search.idx")], { env: { ...process.env, ...node?.env }, encoding: "utf8" });
  expect(run.stderr).toBe("");
  expect(JSON.parse(run.stdout)).toEqual({ hits: 20 });
  expect(existsSync(join(dir, "node-search.idx"))).toBe(true);
});
