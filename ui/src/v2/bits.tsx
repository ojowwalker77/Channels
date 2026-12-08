import { cx } from "~/kit/bits"
import { Icon } from "~/kit/icons"
import { t } from "~/i18n/i18n"
import type { ThreadState } from "~/v2/parts"

export const PALETTE_EVENT = "kiwi:v2:palette"

export const STATE_WORDS: Record<ThreadState, () => string> = {
  needs: () => t("v2.state.needs"),
  working: () => t("v2.state.working"),
  review: () => t("v2.state.review"),
  todo: () => t("v2.state.todo"),
  done: () => t("v2.state.done"),
}

export function StateIcon({ state }: { state: ThreadState }) {
  return <span className={cx("v2-state", `is-${state}`)}>{state === "done" && <Icon name="check" size={9} />}</span>
}

export function IconButton({ icon, label, active, onClick }: { icon: Parameters<typeof Icon>[0]["name"]; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={cx("v2-icon-btn", active && "is-active")} aria-label={label} title={label} aria-pressed={active} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  )
}
