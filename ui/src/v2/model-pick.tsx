import type { Kit } from "@kiwi/core/kits.ts"

import { t } from "~/i18n/i18n"
import { cx } from "~/kit/bits"

export interface Chosen {
  model?: string
  effort?: string
}

export function ModelPick({ kit, chosen, who, onChange, className }: { kit: Kit; chosen: Chosen; who: string; onChange: (next: Chosen) => void; className?: string }) {
  const model = chosen.model ?? kit.model ?? kit.models[0]?.id ?? ""
  const effort = chosen.effort ?? kit.effort ?? ""
  return (
    <div className={cx("v2-model-pick", className)}>
      <select className="v2-role-pick" aria-label={t("v2.agents.model", { role: who })} value={model} onChange={(e) => onChange({ ...chosen, model: e.target.value })}>
        {kit.models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      {kit.efforts.length > 0 && (
        <select className="v2-role-pick" aria-label={t("v2.agents.effort", { role: who })} value={effort} onChange={(e) => onChange({ ...chosen, effort: e.target.value })}>
          {!effort && <option value="" disabled />}
          {kit.efforts.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
