import { type ReactNode, useState } from "react"

import { cx } from "~/kit/bits"
import { Icon } from "~/kit/icons"
import { OutsideLink } from "~/kit/outside"
import { ago, useNow } from "~/kit/time"
import type { Channel, Task } from "~/model"
import { useGo, useOpenToType } from "~/nav"
import { nickname, Shown } from "~/names"
import { wordsPlain } from "~/words"
import { t } from "~/i18n/i18n"
import { AgentList, agentsOf, RoleList } from "~/v2/agents"
import { IconButton, StateIcon } from "~/v2/bits"
import { artifactsOf, groupThreads, memoryOf, stateOf, threadsOf, type Artifact, type ThreadState } from "~/v2/parts"

const FRESH_MS = 24 * 60 * 60 * 1000
const TICK_MS = 60_000

const GROUP_WORDS: Record<ThreadState, () => string> = {
  needs: () => t("v2.group.needs"),
  working: () => t("v2.group.working"),
  review: () => t("v2.group.review"),
  todo: () => t("v2.group.todo"),
  done: () => t("v2.group.done"),
}

type Tab = "threads" | "context"

function useFolds(shutAtFirst: readonly string[]): [ReadonlySet<string>, (key: string) => void] {
  const [shut, setShut] = useState<ReadonlySet<string>>(() => new Set(shutAtFirst))
  const flip = (key: string) =>
    setShut((was) => {
      const next = new Set(was)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return [shut, flip]
}

function Section({ title, count, open, onToggle, children }: { title: string; count?: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="v2-section">
      <button type="button" className="v2-section-head" aria-expanded={open} onClick={onToggle}>
        <span>{title}</span>
        {count !== undefined && <span className="num">· {count}</span>}
        <Icon name={open ? "down" : "chevron"} size={10} />
      </button>
      {open && children}
    </section>
  )
}

export function SidePanel({ channel, here, onClose }: { channel: Channel; here: number | undefined; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("threads")
  const needs = threadsOf(channel).open.filter((task) => stateOf(task) === "needs").length
  return (
    <aside className="v2-side">
      <div className="v2-side-head">
        <div className="v2-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "threads"} className={cx("v2-tab", tab === "threads" && "is-on")} onClick={() => setTab("threads")}>
            {t("v2.threads")}
            {needs > 0 && (
              <span className="v2-badge num" title={t("v2.project.needs", { count: needs })}>
                {needs}
              </span>
            )}
          </button>
          <button type="button" role="tab" aria-selected={tab === "context"} className={cx("v2-tab", tab === "context" && "is-on")} onClick={() => setTab("context")}>
            {t("v2.side.context")}
          </button>
        </div>
        <span className="v2-grow" />
        <IconButton icon="sidebar" label={t("v2.side.close")} onClick={onClose} />
      </div>
      {tab === "threads" ? <ThreadsTab channel={channel} here={here} /> : <ContextTab channel={channel} />}
    </aside>
  )
}

function ThreadsTab({ channel, here }: { channel: Channel; here: number | undefined }) {
  const open = useOpenToType()
  const [query, setQuery] = useState("")
  const [shut, flip] = useFolds(["done"])
  const { open: live, done } = threadsOf(channel)
  const q = query.trim().toLowerCase()
  const groups = groupThreads([...live, ...done].filter((task) => !q || wordsPlain(task.title, channel.nicknames).toLowerCase().includes(q)))
  const artifacts = q ? [] : artifactsOf(channel)
  const now = useNow(TICK_MS)
  return (
    <div className="v2-side-scroll">
      <label className="v2-search">
        <Icon name="search" size={14} />
        <input value={query} placeholder={t("v2.side.search")} aria-label={t("v2.side.search")} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {artifacts.length > 0 && (
        <Section title={t("v2.side.artifacts")} open={!shut.has("artifacts")} onToggle={() => flip("artifacts")}>
          <div className="v2-artifacts">
            {artifacts.map((item) => (
              <ArtifactCard key={item.key} item={item} now={now} />
            ))}
          </div>
        </Section>
      )}
      {groups.map((group) => (
        <Section key={group.state} title={GROUP_WORDS[group.state]()} count={group.tasks.length} open={!!q || !shut.has(group.state)} onToggle={() => flip(group.state)}>
          <div className="v2-rows">
            {group.tasks.map((task) => (
              <ThreadRow key={task.id} channel={channel} task={task} here={task.id === here} onOpen={() => open(channel.code, { kind: "task", task: task.id })} />
            ))}
          </div>
        </Section>
      ))}
      {groups.length === 0 && <p className="v2-side-note">{q ? t("v2.side.none.found") : t("v2.threads.none")}</p>}
    </div>
  )
}

function ThreadRow({ channel, task, here, onOpen }: { channel: Channel; task: Task; here: boolean; onOpen: () => void }) {
  const state = stateOf(task)
  const step = task.steps?.find((s) => s.state === "current")
  const about = step ? wordsPlain(step.words, channel.nicknames) : task.detail ? wordsPlain(task.detail, channel.nicknames) : undefined
  const sub = [task.owner && nickname(channel, task.owner), about].filter(Boolean).join(" · ")
  return (
    <button type="button" className={cx("v2-row", here && "is-current")} aria-current={here || undefined} onClick={onOpen}>
      <StateIcon state={state} />
      <span className="v2-row-text">
        <span className="v2-row-title">
          <Shown value={task.title} />
        </span>
        {sub && <span className="v2-row-sub">{sub}</span>}
      </span>
      <span className="v2-row-end">
        {task.pr && (
          <span className="v2-row-pr num">
            <Icon name="pr" size={11} />
            {task.pr.number}
          </span>
        )}
        {(task.mentions ?? 0) > 0 && <span className="v2-unread" />}
        <span className="v2-row-time num">{ago(task.updatedAt)}</span>
      </span>
    </button>
  )
}

function ArtifactCard({ item, now }: { item: Artifact; now: number }) {
  const go = useGo()
  const fresh = now - item.at < FRESH_MS
  const tone = item.kind === "pr" ? item.pr.state : "spec"
  const body = (
    <>
      <span className={cx("v2-artifact-thumb", `is-${tone}`)}>
        <Icon name={item.kind === "pr" ? "pr" : "spec"} size={14} />
        <span className="v2-artifact-line" />
        <span className="v2-artifact-line" />
        <span className="v2-artifact-line" />
      </span>
      <span className="v2-artifact-title">{item.kind === "pr" ? item.pr.title : <Shown value={item.spec.title} />}</span>
      <span className="v2-artifact-meta">
        <span className="num">{item.kind === "pr" ? `#${item.pr.number} · ${ago(item.at)}` : `${t("v2.artifact.spec")} · ${ago(item.at)}`}</span>
        {fresh && <span className="v2-fresh">{t("v2.artifact.new")}</span>}
      </span>
    </>
  )
  if (item.kind === "pr")
    return (
      <OutsideLink className="v2-artifact" href={item.pr.url} title={item.pr.title}>
        {body}
      </OutsideLink>
    )
  return (
    <button type="button" className="v2-artifact" onClick={() => go({ to: "spec", ask: item.spec.ask })}>
      {body}
    </button>
  )
}

function ContextTab({ channel }: { channel: Channel }) {
  const [shut, flip] = useFolds(["roles"])
  const memory = memoryOf(channel)
  const agents = agentsOf(channel)
  return (
    <div className="v2-side-scroll">
      {channel.goal && (
        <Section title={t("v2.context.goal")} open={!shut.has("goal")} onToggle={() => flip("goal")}>
          <p className="v2-context-text">{channel.goal}</p>
        </Section>
      )}
      <Section title={t("v2.context.memory")} count={memory.length} open={!shut.has("memory")} onToggle={() => flip("memory")}>
        {memory.length === 0 ? (
          <p className="v2-side-note">{t("v2.context.memory.none")}</p>
        ) : (
          <dl className="v2-memory">
            {memory.map((fact) => (
              <div key={fact.key} className="v2-memory-row">
                <dt>{fact.key}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Section>
      <Section title={t("v2.agents")} count={agents.length} open={!shut.has("agents")} onToggle={() => flip("agents")}>
        <AgentList channel={channel} />
      </Section>
      <Section title={t("v2.agents.roles")} open={!shut.has("roles")} onToggle={() => flip("roles")}>
        <RoleList channel={channel} />
      </Section>
      {channel.repos.length > 0 && (
        <Section title={t("v2.context.repos")} count={channel.repos.length} open={!shut.has("repos")} onToggle={() => flip("repos")}>
          <div className="v2-side-list">
            {channel.repos.map((repo) => (
              <div key={repo} className="v2-menu-row is-static">
                <Icon name="github" size={14} />
                <span className="v2-grow">{repo}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  )
}
