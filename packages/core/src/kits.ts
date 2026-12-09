import type { SpawnHarness } from "./spawn-harnesses.ts";

export interface Choice {
  id: string;
  label: string;
}

export interface Kit {
  models: Choice[];
  efforts: Choice[];
  model: string | null;
  effort: string | null;
}

export type Kits = Partial<Record<SpawnHarness, Kit>>;

const EFFORT_WORDS: Record<string, string> = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };

export const effortChoice = (id: string): Choice => ({ id, label: EFFORT_WORDS[id] ?? id });

export const CLAUDE_KIT: Kit = {
  models: [
    { id: "fable", label: "Fable" },
    { id: "opus", label: "Opus" },
    { id: "sonnet", label: "Sonnet" },
    { id: "haiku", label: "Haiku" },
  ],
  efforts: ["low", "medium", "high", "xhigh", "max"].map(effortChoice),
  model: "opus",
  effort: "high",
};

const WORD = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,119}$/;

function choices(v: unknown): Choice[] | null {
  if (!Array.isArray(v)) return null;
  const out: Choice[] = [];
  for (const c of v) {
    if (!c || typeof c !== "object") return null;
    const { id, label } = c as Record<string, unknown>;
    if (typeof id !== "string" || !WORD.test(id) || typeof label !== "string" || label.length > 120) return null;
    out.push({ id, label });
  }
  return out;
}

export function readKit(x: unknown): Kit | null {
  if (!x || typeof x !== "object") return null;
  const k = x as Record<string, unknown>;
  const models = choices(k.models);
  const efforts = choices(k.efforts);
  if (!models || !efforts) return null;
  const model = typeof k.model === "string" && models.some((m) => m.id === k.model) ? k.model : null;
  const effort = typeof k.effort === "string" && efforts.some((e) => e.id === k.effort) ? k.effort : null;
  return { models, efforts, model, effort };
}

export interface Picked {
  model?: string;
  effort?: string;
}

export function pickFrom(kit: Kit | undefined, label: string, want: Picked): Picked | string {
  if (!kit) return want;
  const model = want.model ?? kit.model ?? undefined;
  const effort = want.effort ?? kit.effort ?? undefined;
  if (model && kit.models.length && !kit.models.some((m) => m.id === model)) return `${label} doesn't offer the model ${model}: pick one of ${kit.models.map((m) => m.id).join(", ")}`;
  if (effort && kit.efforts.length && !kit.efforts.some((e) => e.id === effort)) return `${label} doesn't take the effort ${effort}: pick one of ${kit.efforts.map((e) => e.id).join(", ")}`;
  if (effort && !kit.efforts.length) return `${label} takes no effort here: drop --effort`;
  return { ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
}
