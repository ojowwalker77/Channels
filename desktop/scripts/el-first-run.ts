import type { Page } from "playwright-core";

import { clickButton, fillIn, gone, sendMessage } from "./eb-first-run.ts";
import { until } from "./el-drive.ts";

const tries = (what: string, ms: number, act: () => Promise<boolean>) => until(what, ms, () => act().then((done) => (done ? true : null)));

export async function firstChannel(page: Page, messages: string[]): Promise<void> {
  const probe = (fn: () => Promise<boolean>) => fn().catch(() => false);
  const onboarding = await page.evaluate(() => !!document.querySelector("dialog.onb[open]"));
  if (onboarding) {
    await tries("the onboarding", 30_000, () => probe(() => page.evaluate(clickButton, { name: "continue", within: ".onb" })));
    await tries("the onboarding's second screen", 10_000, () => probe(() => page.evaluate(clickButton, { name: "continue", within: ".onb:has(.onb-wire)" })));
    await tries("the onboarding closes", 10_000, () => probe(() => page.evaluate(gone, { selector: "dialog.onb" })));
  }
  const first = await until("the name field or New channel", 60_000, () =>
    page.evaluate(() =>
      document.querySelector('input[aria-label="Your name"]') ? "name" : [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "New channel") ? "channel" : null,
    ),
  );
  if (first === "name") {
    await tries("the name field", 10_000, () => probe(() => page.evaluate(fillIn, { selector: 'input[aria-label="Your name"]', value: "Jonatas" })));
    await tries("Continue", 10_000, () => probe(() => page.evaluate(clickButton, { name: "Continue", within: "body" })));
  }
  await tries("New channel", 60_000, () => probe(() => page.evaluate(clickButton, { name: "New channel", within: "body" })));
  await tries("the new channel's name", 10_000, () => probe(() => page.evaluate(fillIn, { selector: '[role="dialog"] input', value: "cold" })));
  await tries("Create channel", 10_000, () => probe(() => page.evaluate(clickButton, { name: "Create channel", within: '[role="dialog"]' })));
  for (const text of messages) await tries(`"${text}", sent and in the conversation`, 60_000, () => probe(() => page.evaluate(sendMessage, { text, shows: text })));
}
