import "~/i18n/en/v2"
import "~/styles/v2.css"

import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react"

import { Conversation } from "~/chat/conversation"
import { later } from "~/kit/later"
import { cx } from "~/kit/bits"
import { Boundary } from "~/kit/boundary"
import { Icon } from "~/kit/icons"
import { ago } from "~/kit/time"
import type { Channel, Spec, Task } from "~/model"
import { useApp, useGo, useNav, useOpenToType } from "~/nav"
import { Shown, shown } from "~/names"
import { wordsPlain } from "~/words"
import { t } from "~/i18n/i18n"
import { IconButton, PALETTE_EVENT, STATE_WORDS, StateIcon } from "~/v2/bits"
import { NoCoordinator } from "~/v2/new-project"
import { coordinatorOf, mainChatKeeps, projectCards, stateOf, threadsOf } from "~/v2/parts"
import { SidePanel } from "~/v2/side"

const SettingsSheet = later(() => import("~/v2/settings").then((m) => m.SettingsSheet))
const NewProjectSheet = later(() => import("~/v2/new-project").then((m) => m.NewProjectSheet))
const SpecPage = later(() => import("~/specs/page").then((m) => m.SpecPage))

const GENERAL = { kind: "room", room: "general" } as const
const PALETTE_ROWS = 7
const SIDE_KEY = "kiwi:v2:side"
const SIDE_ROOM = 880

export function V2Shell() {
  const { app, nav } = useApp()
  const channel = app.channel
  const thread = channel && nav.where.kind === "task" ? channel.tasks.find((k) => k.id === (nav.where as { task: number }).task) : undefined
  const spec = channel && nav.tab === "specs" && nav.spec !== undefined ? channel.specs?.find((s) => s.ask === nav.spec) : undefined
  return (
    <div className="v2">
      <Boundary resetKey={`${channel?.code ?? "home"}\n${thread?.id ?? ""}\n${spec?.ask ?? ""}`}>
        {!channel ? <Home /> : <Project channel={channel} task={spec ? undefined : thread} spec={spec} />}
      </Boundary>
      <Palette channel={channel ?? null} />
      {nav.page === "settings" && (
        <Suspense fallback={null}>
          <SettingsSheet />
        </Suspense>
      )}
      {nav.dialog === "new-channel" && (
        <Suspense fallback={null}>
          <NewProjectSheet />
        </Suspense>
      )}
    </div>
  )
}

function useSide(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => {
    try {
      const kept = localStorage.getItem(SIDE_KEY)
      return kept ? kept === "open" : window.innerWidth > SIDE_ROOM
    } catch {
      // storage can be off (private windows); the panel then opens when there is room for it
      return window.innerWidth > SIDE_ROOM
    }
  })
  const set = (next: boolean) => {
    setOpen(next)
    try {
      localStorage.setItem(SIDE_KEY, next ? "open" : "shut")
    } catch {
      // storage can be off; the choice then lasts until reload
    }
  }
  return [open, set]
}

function useDismiss(open: boolean, close: () => void, root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close()
    }
    const down = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close()
    }
    window.addEventListener("keydown", key)
    window.addEventListener("pointerdown", down)
    return () => {
      window.removeEventListener("keydown", key)
      window.removeEventListener("pointerdown", down)
    }
  }, [open, close, root])
}

function useMenu() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const close = useMemo(() => () => setOpen(false), [])
  useDismiss(open, close, root)
  return { open, setOpen, root, close }
}

function Project({ channel, task, spec }: { channel: Channel; task: Task | undefined; spec: Spec | undefined }) {
  const [side, setSide] = useSide()
  return (
    <div className={cx("v2-project", side && "has-side")}>
      <section className="v2-main">
        <MainBar channel={channel} task={task} spec={spec} side={side} onSide={() => setSide(true)} />
        <div className={cx("v2-chat", spec ? "is-page" : task ? "is-thread" : "is-lead")}>
          <Suspense fallback={null}>
            {spec ? <SpecPage key={`${channel.code}:${spec.ask}`} channel={channel} spec={spec} /> : task ? <ThreadChat channel={channel} task={task} /> : <LeadChat channel={channel} />}
          </Suspense>
        </div>
      </section>
      {side && <SidePanel channel={channel} here={task?.id} onClose={() => setSide(false)} />}
    </div>
  )
}

function MainBar({ channel, task, spec, side, onSide }: { channel: Channel; task: Task | undefined; spec: Spec | undefined; side: boolean; onSide: () => void }) {
  const open = useOpenToType()
  const back = () => open(channel.code, GENERAL)
  const inside = task ? <Shown value={task.title} /> : spec ? <Shown value={spec.title} /> : null
  return (
    <header className="v2-bar">
      {inside ? (
        <>
          <IconButton icon="back" label={t("v2.back", { name: channel.title })} onClick={back} />
          <button type="button" className="v2-crumb" onClick={back}>
            {channel.title}
          </button>
          <span className="v2-crumb-sep">/</span>
          <span className="v2-bar-title">{inside}</span>
          {task && <StateTag task={task} />}
          {task && <Steps task={task} />}
        </>
      ) : (
        <ProjectMenu channel={channel} />
      )}
      <span className="v2-grow" />
      <BarTools />
      {!side && <IconButton icon="sidebar" label={t("v2.side.open")} onClick={onSide} />}
    </header>
  )
}

function BarTools() {
  const go = useGo()
  const nav = useNav()
  return (
    <>
      <IconButton icon="search" label={t("v2.palette.open")} onClick={() => window.dispatchEvent(new Event(PALETTE_EVENT))} />
      <IconButton icon="gear" label={t("v2.settings")} active={nav.page === "settings"} onClick={() => go({ to: "settings" })} />
    </>
  )
}

function StateTag({ task }: { task: Task }) {
  const state = stateOf(task)
  return (
    <span className={cx("v2-state-tag", `is-${state}`)}>
      <StateIcon state={state} />
      {STATE_WORDS[state]()}
    </span>
  )
}

function ProjectMenu({ channel }: { channel: Channel }) {
  const { app } = useApp()
  const go = useGo()
  const { open, setOpen, root, close } = useMenu()
  const others = projectCards(app.channels, app.home).filter((c) => c.code !== channel.code)
  return (
    <div className="v2-anchor" ref={root}>
      <button type="button" className={cx("v2-project-btn", open && "is-open")} aria-expanded={open} aria-haspopup="menu" title={t("v2.switch")} onClick={() => setOpen(!open)}>
        <span className="v2-project-tile">
          <Icon name="folder" size={14} />
        </span>
        <span className="v2-project-name">{channel.title}</span>
        <Icon name="down" size={10} />
      </button>
      {open && (
        <div className="v2-popup v2-drop" role="menu">
          <div className="v2-menu-scroll">
            {others.length > 0 && <p className="v2-menu-head">{t("v2.switch")}</p>}
            {others.map((card) => (
              <button
                key={card.code}
                type="button"
                role="menuitem"
                className="v2-menu-row"
                onClick={() => {
                  close()
                  go({ to: "channel", code: card.code })
                }}
              >
                <span className={cx("v2-indicator", card.needsYou > 0 && "is-needs")} />
                <span className="v2-grow">{card.title}</span>
                {card.needsYou > 0 && <span className="v2-menu-count num">{card.needsYou}</span>}
              </button>
            ))}
            {others.length > 0 && <hr className="v2-divider" />}
            <button
              type="button"
              role="menuitem"
              className="v2-menu-row"
              onClick={() => {
                close()
                go({ to: "home" })
              }}
            >
              <Icon name="folder" size={13} />
              <span className="v2-grow">{t("v2.projects.all")}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="v2-menu-row"
              onClick={() => {
                close()
                go({ to: "dialog", dialog: "new-channel" })
              }}
            >
              <Icon name="plus" size={13} />
              <span className="v2-grow">{t("v2.new.project")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Steps({ task }: { task: Task }) {
  const { open, setOpen, root } = useMenu()
  const steps = task.steps ?? []
  if (!steps.length) return null
  const finished = steps.filter((s) => s.state === "done").length
  return (
    <div className="v2-anchor" ref={root}>
      <button type="button" className={cx("v2-bar-btn", open && "is-open")} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="v2-ring" style={{ "--done": `${(finished / steps.length) * 360}deg` } as CSSProperties} />
        <span>{t("v2.thread.steps", { done: finished, count: steps.length })}</span>
      </button>
      {open && (
        <div className="v2-popup v2-drop is-wide">
          <ol className="v2-steps">
            {steps.map((s) => (
              <li key={s.id} className={`is-${s.state}`}>
                <span className="v2-step-mark">{s.state === "done" && <Icon name="check" size={10} />}</span>
                <span>
                  <Shown value={s.words} />
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}

function Home() {
  const { app } = useApp()
  const go = useGo()
  const [query, setQuery] = useState("")
  const cards = projectCards(app.channels, app.home)
  const q = query.trim().toLowerCase()
  const found = q ? cards.filter((c) => c.title.toLowerCase().includes(q)) : cards
  return (
    <main className="v2-home">
      <header className="v2-bar">
        <span className="v2-grow" />
        <BarTools />
      </header>
      <div className="v2-home-scroll">
        <div className="v2-home-body">
          <div className="v2-home-head">
            <h1 className="v2-home-title">{t("v2.projects")}</h1>
            <button type="button" className="v2-btn is-primary" onClick={() => go({ to: "dialog", dialog: "new-channel" })}>
              <Icon name="plus" size={14} />
              {t("v2.new.project")}
            </button>
          </div>
          {cards.length === 0 ? (
            <div className="v2-empty">
              <p>{t("v2.projects.empty")}</p>
            </div>
          ) : (
            <>
              <label className="v2-search is-big">
                <Icon name="search" size={16} />
                <input value={query} placeholder={t("v2.home.search")} aria-label={t("v2.home.search")} spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <div className="v2-board">
                {found.map((card) => (
                  <button key={card.code} type="button" className="v2-card" onClick={() => go({ to: "channel", code: card.code })}>
                    <span className="v2-card-title">{card.title}</span>
                    <span className="v2-card-desc">{card.coordinator ? t("v2.project.coordinator", { name: card.coordinator }) : t("v2.project.no.coordinator")}</span>
                    <span className="v2-card-foot">
                      {card.needsYou > 0 && (
                        <span className="v2-tag is-needs">
                          <span className="v2-indicator is-needs" />
                          {t("v2.project.needs", { count: card.needsYou })}
                        </span>
                      )}
                      {card.working > 0 && (
                        <span className="v2-tag">
                          <span className="v2-indicator is-working" />
                          {t("v2.project.working", { count: card.working })}
                        </span>
                      )}
                      <span className="v2-card-time num">{ago(card.last)}</span>
                    </span>
                  </button>
                ))}
              </div>
              {found.length === 0 && <p className="v2-side-note">{t("v2.palette.none")}</p>}
            </>
          )}
        </div>
      </div>
    </main>
  )
}

function LeadChat({ channel }: { channel: Channel }) {
  const coordinator = coordinatorOf(channel)
  const keep = useMemo(() => mainChatKeeps({ lead: channel.lead, people: channel.people }), [channel.lead, channel.people])
  if (!coordinator)
    return (
      <div className="v2-empty">
        <NoCoordinator channel={channel} />
      </div>
    )
  const name = shown(coordinator)
  return <Conversation channel={channel} jump={null} keep={keep} placeholder={name === t("v2.agents.coordinator") ? t("v2.message.coordinator.plain") : t("v2.message.coordinator", { name })} />
}

function ThreadChat({ channel, task }: { channel: Channel; task: Task }) {
  const nav = useNav()
  const owner = task.owner ? channel.people.find((p) => p.name === task.owner) : undefined
  return <Conversation key={`${nav.visit}`} channel={channel} jump={null} placeholder={owner ? t("v2.message.agent", { name: shown(owner) }) : undefined} />
}

interface PaletteItem {
  key: string
  group: "threads" | "projects" | "actions"
  title: ReactNode
  text: string
  note?: string
  dot?: string
  icon?: Parameters<typeof Icon>[0]["name"]
  run: () => void
}

function fuzzy(text: string, query: string): number | null {
  const hay = text.toLowerCase()
  const q = query.toLowerCase()
  const at = hay.indexOf(q)
  if (at >= 0) return 1000 - at
  let from = 0
  for (const ch of q) {
    const i = hay.indexOf(ch, from)
    if (i < 0) return null
    from = i + 1
  }
  return 100 - from
}

function usePaletteItems(channel: Channel | null, close: () => void): PaletteItem[] {
  const { app } = useApp()
  const go = useGo()
  const open = useOpenToType()
  const items: PaletteItem[] = []
  if (channel) {
    for (const task of threadsOf(channel).open) {
      const state = stateOf(task)
      items.push({
        key: `t${task.id}`,
        group: "threads",
        title: <Shown value={task.title} />,
        text: wordsPlain(task.title, channel.nicknames),
        note: STATE_WORDS[state](),
        dot: state,
        run: () => {
          close()
          open(channel.code, { kind: "task", task: task.id })
        },
      })
    }
  }
  for (const card of projectCards(app.channels, app.home)) {
    items.push({
      key: `p${card.code}`,
      group: "projects",
      title: card.title,
      text: card.title,
      note: ago(card.last),
      dot: card.code === channel?.code ? "current" : card.needsYou > 0 ? "needs" : undefined,
      run: () => {
        close()
        go({ to: "channel", code: card.code })
      },
    })
  }
  items.push(
    {
      key: "new",
      group: "actions",
      title: t("v2.new.project"),
      text: t("v2.new.project"),
      icon: "plus",
      run: () => {
        close()
        go({ to: "dialog", dialog: "new-channel" })
      },
    },
    {
      key: "home",
      group: "actions",
      title: t("v2.projects"),
      text: t("v2.projects"),
      icon: "folder",
      run: () => {
        close()
        go({ to: "home" })
      },
    },
    {
      key: "settings",
      group: "actions",
      title: t("v2.settings"),
      text: t("v2.settings"),
      icon: "gear",
      run: () => {
        close()
        go({ to: "settings" })
      },
    }
  )
  return items
}

const GROUP_WORDS: Record<PaletteItem["group"], () => string> = {
  threads: () => t("v2.threads"),
  projects: () => t("v2.projects"),
  actions: () => t("v2.palette.actions"),
}

function Palette({ channel }: { channel: Channel | null }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        e.stopImmediatePropagation()
        setOpen((was) => !was)
      }
    }
    const show = () => setOpen(true)
    window.addEventListener("keydown", key, true)
    window.addEventListener(PALETTE_EVENT, show)
    return () => {
      window.removeEventListener("keydown", key, true)
      window.removeEventListener(PALETTE_EVENT, show)
    }
  }, [])
  if (!open) return null
  return <PaletteSheet channel={channel} close={() => setOpen(false)} />
}

function PaletteSheet({ channel, close }: { channel: Channel | null; close: () => void }) {
  const [query, setQuery] = useState("")
  const [pick, setPick] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const all = usePaletteItems(channel, close)
  const q = query.trim()
  const shown = q
    ? all
        .map((item, i) => ({ item, i, score: fuzzy(`${item.text} ${item.note ?? ""}`, q) }))
        .filter((x): x is { item: PaletteItem; i: number; score: number } => x.score !== null)
        .sort((a, b) => (a.item.group === b.item.group ? b.score - a.score || a.i - b.i : a.i - b.i))
        .map((x) => x.item)
    : all
  const at = shown.length ? Math.min(Math.max(pick, 0), shown.length - 1) : 0
  useEffect(() => {
    list.current?.querySelector(`[data-row="${at}"]`)?.scrollIntoView({ block: "nearest" })
  }, [at])
  const keys = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setPick(at + 1 >= shown.length ? 0 : at + 1)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setPick(at - 1 < 0 ? shown.length - 1 : at - 1)
    } else if (e.key === "Enter") {
      e.preventDefault()
      shown[at]?.run()
    } else if (e.key === "Escape") {
      e.preventDefault()
      close()
    }
  }
  return (
    <div className="v2-scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="v2-palette" role="dialog" aria-label={t("v2.palette.open")}>
        <label className="v2-palette-search">
          <Icon name="search" size={15} />
          <input
            autoFocus
            value={query}
            placeholder={t("v2.palette.search")}
            aria-label={t("v2.palette.search")}
            onChange={(e) => {
              setQuery(e.target.value)
              setPick(0)
            }}
            onKeyDown={keys}
          />
        </label>
        <div className="v2-palette-line" />
        {shown.length === 0 ? (
          <p className="v2-palette-none">{t("v2.palette.none")}</p>
        ) : (
          <div className="v2-palette-list" ref={list} role="listbox" style={{ "--rows": Math.min(shown.length, PALETTE_ROWS) } as CSSProperties}>
            {shown.map((item, i) => {
              const head = i === 0 || shown[i - 1]?.group !== item.group ? GROUP_WORDS[item.group]() : null
              return (
                <div key={item.key} className="v2-palette-block">
                  {head && <p className="v2-palette-head">{head}</p>}
                  <button type="button" role="option" aria-selected={i === at} data-row={i} className={cx("v2-palette-row", i === at && "is-on")} onMouseMove={() => setPick(i)} onClick={item.run}>
                    <span className="v2-palette-slot">{item.icon ? <Icon name={item.icon} size={14} /> : <span className={cx("v2-indicator", item.dot && `is-${item.dot}`)} />}</span>
                    <span className="v2-grow">{item.title}</span>
                    {item.note && <span className="v2-palette-note">{item.note}</span>}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
