import { useState } from "react"

import { t } from "~/i18n/i18n"
import { cx } from "~/kit/bits"
import { Icon } from "~/kit/icons"
import { ART, LOGOS } from "~/kit/logos"
import type { Channel, Harness, Spec } from "~/model"
import { useGo } from "~/nav"
import { Shown } from "~/names"
import { SpecPage } from "~/specs/page"
import { specGroupsOf, specHarnesses } from "~/v2/parts"

function HarnessMark({ harness }: { harness: Harness }) {
  const logo = LOGOS[harness]
  const art = ART[harness]
  if (!logo && !art) return null
  return (
    <svg className="v2-spec-mark" viewBox="0 0 24 24" aria-label={harness} role="img">
      {art ? <image {...art} /> : logo!.map((p, i) => <path key={i} d={p.d} transform={p.transform} fillRule={p.rule} opacity={p.opacity} />)}
    </svg>
  )
}

const STAGE_WORDS: Record<Spec["stage"], () => string> = {
  draft: () => t("v2.specs.stage.draft"),
  queued: () => t("v2.specs.stage.queued"),
  working: () => t("v2.specs.stage.working"),
  delivered: () => t("v2.specs.stage.delivered"),
  accepted: () => t("v2.specs.stage.accepted"),
  dropped: () => t("v2.specs.stage.dropped"),
}

function SpecRow({ channel, spec, needs, onPick }: { channel: Channel; spec: Spec; needs?: boolean; onPick?: () => void }) {
  const go = useGo()
  const marks = specHarnesses(channel, spec)
  return (
    <button
      type="button"
      className={cx("v2-rail-row", "v2-menu-row", "is-tall", needs && "is-needs")}
      onClick={() => {
        onPick?.()
        go({ to: "spec", ask: spec.ask })
      }}
    >
      <span className={cx("v2-indicator", needs ? "is-needs" : spec.stage === "working" && "is-working")} />
      <span className="v2-rail-text v2-menu-text">
        <span className="v2-rail-name v2-menu-title">
          <Shown value={spec.title} />
        </span>
        <span className="v2-rail-meta v2-menu-desc">{[STAGE_WORDS[spec.stage](), spec.room ? `#${spec.room}` : null].filter(Boolean).join(" · ")}</span>
      </span>
      {marks.length > 0 && (
        <span className="v2-spec-marks">
          {marks.map((h) => (
            <HarnessMark key={h} harness={h} />
          ))}
        </span>
      )}
    </button>
  )
}

function Group({ channel, title, specs, needs, onPick }: { channel: Channel; title: string; specs: Spec[]; needs?: boolean; onPick?: () => void }) {
  if (!specs.length) return null
  return (
    <>
      <p className="v2-rail-head v2-menu-head">{title}</p>
      {specs.map((s) => (
        <SpecRow key={s.ask} channel={channel} spec={s} needs={needs} onPick={onPick} />
      ))}
    </>
  )
}

export function SpecsSection({ channel, onPick }: { channel: Channel; onPick?: () => void }) {
  const [showResolved, setShowResolved] = useState(false)
  const groups = specGroupsOf(channel)
  const none = !groups.needs.length && !groups.working.length && !groups.next.length && !groups.resolved.length
  return (
    <section className="v2-rail-section v2-specs" aria-label={t("v2.specs")}>
      {none && <p className="v2-menu-note">{t("v2.specs.none")}</p>}
      <Group channel={channel} title={t("v2.specs.needs")} specs={groups.needs} needs onPick={onPick} />
      <Group channel={channel} title={t("v2.specs.working")} specs={groups.working} onPick={onPick} />
      <Group channel={channel} title={t("v2.specs.next")} specs={groups.next} onPick={onPick} />
      {groups.resolved.length > 0 && (
        <>
          <button type="button" className="v2-menu-row is-filled" aria-expanded={showResolved} onClick={() => setShowResolved(!showResolved)}>
            <span className="v2-grow">{t("v2.specs.resolved", { count: groups.resolved.length })}</span>
            <Icon name={showResolved ? "down" : "chevron"} size={11} />
          </button>
          {showResolved && groups.resolved.map((s) => <SpecRow key={s.ask} channel={channel} spec={s} onPick={onPick} />)}
        </>
      )}
    </section>
  )
}

export function specsWaiting(channel: Channel): { open: number; needs: number } {
  const g = specGroupsOf(channel)
  return { open: g.needs.length + g.working.length + g.next.length, needs: g.needs.length }
}

export function SpecRoom({ channel, spec }: { channel: Channel; spec: Spec }) {
  return (
    <div className="v2-spec-room">
      <SpecPage channel={channel} spec={spec} />
    </div>
  )
}
