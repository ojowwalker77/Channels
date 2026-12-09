import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readHarnessRow, type HarnessRow } from "@kiwi/core/harnesses.ts";
import { CLAUDE_KIT, pickFrom, readKit, type Kit } from "@kiwi/core/kits.ts";
import { codexKit, kitFromSession, kitsFor } from "../src/headless/kits.ts";

const AGY_SESSION = {
  sessionId: "s-1",
  configOptions: [
    {
      id: "model",
      category: "model",
      type: "select",
      currentValue: "gemini-4-neon",
      options: [
        { value: "gemini-4-neon", name: "Gemini 4 Neon" },
        { value: "claude-opus-5-5", name: "Claude Opus 5.5" },
      ],
    },
    {
      id: "thought_level",
      category: "thought_level",
      type: "select",
      currentValue: "high",
      options: [
        { value: "low", name: "Low" },
        { value: "high", name: "High" },
        { value: "default", name: "Default" },
      ],
    },
    { id: "mode", category: "mode", type: "select", currentValue: "default", options: [{ value: "default", name: "Default" }] },
  ],
};

const AGY_KIT: Kit = {
  models: [
    { id: "gemini-4-neon", label: "Gemini 4 Neon" },
    { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  ],
  efforts: [
    { id: "low", label: "Low" },
    { id: "high", label: "High" },
  ],
  model: "gemini-4-neon",
  effort: "high",
  complete: true,
};

const row = (harness: HarnessRow["harness"], path: string | null, version: string | null = "1.0.0"): HarnessRow => ({ harness, path, version, wake: null, why: null });

describe("the catalog of models each harness runs on demand", () => {
  test("an ACP harness's catalog is what its session offers, never a default placeholder", () => {
    expect(kitFromSession(AGY_SESSION)).toEqual(AGY_KIT);
    expect(kitFromSession({ configOptions: [{ category: "model", currentValue: "default", options: [{ value: "default" }, { value: "x/y", name: "Y" }] }] })).toEqual({
      models: [{ id: "x/y", label: "Y" }],
      efforts: [],
      model: "x/y",
      effort: null,
      complete: true,
    });
    expect(kitFromSession({ sessionId: "s" })).toBeNull();
  });

  test("a spawn without a model or effort gets the catalog's; one an ACP harness doesn't list still starts, with a note", () => {
    expect(pickFrom(AGY_KIT, "Antigravity CLI", {})).toEqual({ picked: { model: "gemini-4-neon", effort: "high" } });
    expect(pickFrom(AGY_KIT, "Antigravity CLI", { model: "claude-opus-5-5" })).toEqual({ picked: { model: "claude-opus-5-5", effort: "high" } });
    expect(pickFrom(AGY_KIT, "Antigravity CLI", { model: "gpt-9", effort: "max" })).toEqual({
      picked: { model: "gpt-9", effort: "max" },
      note: "Antigravity CLI doesn't list the model gpt-9 or the effort max: it starts with them anyway, and keeps its own if it refuses",
    });
    expect(pickFrom({ ...AGY_KIT, efforts: [], effort: null }, "OpenCode", { effort: "high" })).toEqual({ picked: { model: "gemini-4-neon", effort: "high" } });
    expect(pickFrom(undefined, "Codex", { model: "anything" })).toEqual({ picked: { model: "anything" } });
  });

  test("Claude Code and Codex catalogs only fill in what's missing: a full model id or another effort passes as given", () => {
    expect(pickFrom(CLAUDE_KIT, "Claude Code", {})).toEqual({ picked: { model: "opus", effort: "high" } });
    expect(pickFrom(CLAUDE_KIT, "Claude Code", { model: "claude-opus-5-5" })).toEqual({ picked: { model: "claude-opus-5-5", effort: "high" } });
    const codex = { models: [{ id: "gpt-6", label: "gpt-6" }], efforts: [], model: "gpt-6", effort: null };
    expect(pickFrom(codex, "Codex", { model: "gpt-6-mini", effort: "high" })).toEqual({ picked: { model: "gpt-6-mini", effort: "high" } });
  });

  test("a catalog read off the wire keeps only well-formed choices", () => {
    expect(readKit(AGY_KIT)).toEqual(AGY_KIT);
    expect(readKit({ ...AGY_KIT, model: "not-listed" })?.model).toBeNull();
    expect(readKit({ ...AGY_KIT, models: [{ id: "$(rm -rf)", label: "x" }] })).toBeNull();
    expect(readHarnessRow({ ...row("agy", "/bin/agy"), kit: AGY_KIT })?.kit).toEqual(AGY_KIT);
    expect(readHarnessRow({ ...row("agy", "/bin/agy"), kit: { models: "nope" } })).not.toHaveProperty("kit");
  });

  test("codex's catalog is the model its config starts sessions with", () => {
    const home = mkdtempSync(join(tmpdir(), "kiwi-codex-"));
    expect(codexKit({ CODEX_HOME: home })).toBeNull();
    writeFileSync(join(home, "config.toml"), 'model = "gpt-6"\nmodel_reasoning_effort = "high"\n\n[profiles.fast]\nmodel = "gpt-6-mini"\n');
    expect(codexKit({ CODEX_HOME: home })).toEqual({ models: [{ id: "gpt-6", label: "gpt-6" }], efforts: [{ id: "high", label: "High" }], model: "gpt-6", effort: "high" });
  });

  test("an ACP harness is asked once per version and day, a version it can't read is asked every time, and the answer is kept between runs", async () => {
    const was = process.env.KIWI_HOME;
    process.env.KIWI_HOME = mkdtempSync(join(tmpdir(), "kiwi-kits-"));
    try {
      const asked: string[] = [];
      const probe = async (bin: string) => (asked.push(bin), AGY_KIT);
      const rows = [row("agy", "/bin/agy"), row("opencode", null), row("cursor", "/bin/cursor-agent")];
      expect((await kitsFor(rows, 1_000, probe)).agy).toEqual(AGY_KIT);
      await kitsFor(rows, 2_000, probe);
      expect(asked).toEqual(["/bin/agy"]);
      await kitsFor([row("agy", "/bin/agy", null)], 3_000, probe);
      await kitsFor([row("agy", "/bin/agy", null)], 3_500, probe);
      expect(asked.length).toBe(3);
      await kitsFor([row("agy", "/bin/agy", "1.1.0")], 4_000, probe);
      await kitsFor([row("agy", "/bin/agy", "1.1.0")], 4_000 + 25 * 60 * 60_000, probe);
      expect(asked.length).toBe(5);
      expect((await kitsFor([], 5_000, probe)).claude).toEqual(CLAUDE_KIT);
    } finally {
      if (was === undefined) delete process.env.KIWI_HOME;
      else process.env.KIWI_HOME = was;
    }
  });

  test("a probe that fails is kept for ten minutes, and the daemon answers with what it has instead of waiting", async () => {
    const was = process.env.KIWI_HOME;
    process.env.KIWI_HOME = mkdtempSync(join(tmpdir(), "kiwi-kits-"));
    try {
      let calls = 0;
      const failing = async () => (calls++, null);
      expect((await kitsFor([row("agy", "/bin/agy")], 1_000, failing)).agy).toBeUndefined();
      await kitsFor([row("agy", "/bin/agy")], 1_000 + 9 * 60_000, failing);
      expect(calls).toBe(1);
      await kitsFor([row("agy", "/bin/agy")], 1_000 + 11 * 60_000, failing);
      expect(calls).toBe(2);

      let finish: (k: typeof AGY_KIT) => void = () => {};
      const slow = () => new Promise<typeof AGY_KIT>((resolve) => (finish = resolve));
      const started = Date.now();
      expect((await kitsFor([row("agy", "/bin/agy", "2.0.0")], 20 * 60_000, slow, false)).agy).toBeUndefined();
      expect(Date.now() - started).toBeLessThan(1_000);
      finish(AGY_KIT);
      await Bun.sleep(10);
      expect((await kitsFor([row("agy", "/bin/agy", "2.0.0")], 21 * 60_000, slow, false)).agy).toEqual(AGY_KIT);
    } finally {
      if (was === undefined) delete process.env.KIWI_HOME;
      else process.env.KIWI_HOME = was;
    }
  });
});
