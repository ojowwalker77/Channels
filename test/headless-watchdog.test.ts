import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { createHeadlessE2e, type HeadlessE2e } from "./headless-e2e.ts";

setDefaultTimeout(90_000);

let env: HeadlessE2e | null = null;

afterEach(async () => {
  if (!env) return;
  const current = env;
  env = null;
  await current.close();
});

const inputs = (e: HeadlessE2e, handle: string) => e.events(handle).filter((x) => x.ev === "input").length;

describe("T119: a headless coordinator never goes silent", () => {
  test("a turn that stops giving events is restarted, resuming the session, and the message still gets its answer", async () => {
    env = await createHeadlessE2e({ stub: { autoListen: true, replyPrefix: "unstuck" }, env: { KIWI_TURN_STALL_MS: "3000" } });
    const coord = await env.spawnCoordinator({ handle: "clever-fox" });
    const firstAgent = env.liveAgents(coord.handle)[0]!;
    await env.until(() => env!.events(coord.handle).some((e) => e.ev === "listened"), "first turn listened");
    await Bun.sleep(500);
    const before = inputs(env, coord.handle);

    env.setStub({ hangTurn: true });
    const askSeq = await env.owner.ownerCh.send("are you there?", { kind: "msg" });
    await env.until(() => inputs(env!, coord.handle) > before, "the nudge that hangs");
    env.setStub({ hangTurn: false });

    const back = await env.until(() => env!.liveAgents(coord.handle).find((p) => p !== firstAgent), "provider restarted after the stall");
    expect(env.events(coord.handle).some((e) => e.ev === "spawn" && e.pid === back && e.isResume)).toBe(true);
    await env.until(async () => (await env!.owner.ownerCh.history(0)).messages.some((m) => m.from === coord.handle && m.body.includes(`unstuck #${askSeq}`)), "answer after the restart");
    expect(env.readLog(coord.handle)).toContain("restarting it");
  });

  test("a failed turn that left the message unread is nudged again", async () => {
    env = await createHeadlessE2e({ stub: { autoListen: true, replyPrefix: "retried" }, env: { KIWI_RENUDGE_MS: "1000" } });
    const coord = await env.spawnCoordinator({ handle: "clever-fox" });
    const agent = env.liveAgents(coord.handle)[0]!;
    await env.until(() => env!.events(coord.handle).some((e) => e.ev === "listened"), "first turn listened");
    await Bun.sleep(500);
    const before = inputs(env, coord.handle);

    env.setStub({ failTurn: true });
    const askSeq = await env.owner.ownerCh.send("please answer", { kind: "msg" });
    await env.until(() => inputs(env!, coord.handle) > before, "the nudge whose turn fails");
    env.setStub({ failTurn: false });

    await env.until(async () => (await env!.owner.ownerCh.history(0)).messages.some((m) => m.from === coord.handle && m.body.includes(`retried #${askSeq}`)), "answer after the re-nudge");
    expect(env.liveAgents(coord.handle)).toContain(agent);
  });
});
