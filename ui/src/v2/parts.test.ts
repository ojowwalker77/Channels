import { describe, expect, test } from "bun:test"
import type { ChannelTile, HomeChannel, Person, PullRequest, Spec, Task } from "~/model"
import { artifactsOf, groupThreads, mainChatKeeps, memoryOf, projectCards, stateOf, threadsOf } from "~/v2/parts"

const task = (id: number, more: Partial<Task> = {}): Task => ({
  id,
  title: `Task ${id}`,
  status: "doing",
  createdBy: "jow",
  createdAt: 0,
  updatedAt: id,
  notes: [],
  rounds: [],
  history: [],
  archived: false,
  ...more,
})

const tile = (code: string, more: Partial<ChannelTile> = {}): ChannelTile => ({ code, title: code, state: "member", unread: 0, needsYou: 0, last: 0, ...more })

describe("a project's threads are its live tasks, the ones that need someone first", () => {
  test("needs you, then working, then in review, then landing, then to do; newest first within each", () => {
    const tasks = [task(1, { status: "todo" }), task(2, { status: "review" }), task(3), task(4, { status: "waiting" }), task(5), task(6, { status: "landing" })]
    expect(threadsOf({ tasks }).open.map((t) => t.id)).toEqual([4, 5, 3, 2, 6, 1])
  })

  test("done threads are kept apart, newest first, and archived or cancelled ones are left out", () => {
    const tasks = [task(1, { status: "done" }), task(2, { status: "done" }), task(3, { status: "done", archived: true }), task(4, { cancelled: true }), task(5)]
    const threads = threadsOf({ tasks })
    expect(threads.open.map((t) => t.id)).toEqual([5])
    expect(threads.done.map((t) => t.id)).toEqual([2, 1])
  })

  test("a thread's state is one of five words a person reads", () => {
    expect(["waiting", "doing", "review", "landing", "todo", "done"].map((status) => stateOf({ status: status as Task["status"] }))).toEqual(["needs", "working", "review", "review", "todo", "done"])
  })
})

describe("the projects home", () => {
  test("lists the projects you're in, the ones that need you first, then the latest", () => {
    const home: HomeChannel[] = [{ code: "b", title: "b", lead: "atlas", leadName: "Atlas", asks: [], doneToday: 0, red: 0, agents: [] }]
    const cards = projectCards([tile("a", { last: 5 }), tile("b", { needsYou: 2, last: 1 }), tile("c", { last: 9 }), tile("d", { state: "waiting", last: 99 })], home)
    expect(cards.map((c) => c.code)).toEqual(["b", "c", "a"])
    expect(cards[0]?.coordinator).toBe("Atlas")
    expect(cards[1]?.coordinator).toBeNull()
  })
})

describe("the main chat is the user and the coordinator, nobody else", () => {
  const people = [
    { name: "jow", kind: "human" },
    { name: "atlas", kind: "agent" },
    { name: "win", kind: "agent" },
  ] as Person[]

  test("agents other than the coordinator are kept out, people and notices stay", () => {
    const keeps = mainChatKeeps({ lead: "atlas", people })
    expect([{ from: "jow" }, { from: "atlas" }, { from: "win" }, { from: "win", system: true }].map(keeps)).toEqual([true, true, false, true])
  })

  test("with no coordinator yet, everything shows", () => {
    expect(mainChatKeeps({ people })({ from: "win" })).toBe(true)
  })
})

const pr = (number: number, more: Partial<PullRequest> = {}): PullRequest => ({
  repo: "kiwi/app",
  number,
  title: `PR ${number}`,
  url: `https://github.com/kiwi/app/pull/${number}`,
  state: "open",
  checks: "none",
  ...more,
})

describe("the side panel groups threads the way the work stands", () => {
  test("waiting on you, working, in review, up next, then resolved, and only groups that have threads", () => {
    const tasks = [task(1, { status: "done" }), task(2, { status: "todo" }), task(3, { status: "waiting" }), task(4), task(5, { status: "landing" })]
    expect(groupThreads(tasks).map((g) => [g.state, g.tasks.map((t) => t.id)])).toEqual([
      ["needs", [3]],
      ["working", [4]],
      ["review", [5]],
      ["todo", [2]],
      ["done", [1]],
    ])
    expect(groupThreads([task(1)]).map((g) => g.state)).toEqual(["working"])
  })
})

describe("artifacts are the project's pull requests and specs, newest first", () => {
  test("a pull request on a task and on the project shows once", () => {
    const shared = pr(7, { at: 50 })
    const list = artifactsOf({ prs: [shared, pr(8, { at: 10 })], tasks: [task(1, { pr: shared }), task(2, { pr: pr(9, { at: 30 }) })] })
    expect(list.map((a) => a.key)).toEqual([shared.url, pr(9).url, pr(8).url])
  })

  test("a dropped spec is left out, and a merged pull request counts from when it merged", () => {
    const spec = (ask: number, at: number, stage: Spec["stage"]) => ({ ask, edited: { by: "jow", at }, stage }) as Spec
    const list = artifactsOf({ prs: [pr(1, { at: 5, mergedAt: 40 })], tasks: [], specs: [spec(2, 20, "working"), spec(3, 90, "dropped")] })
    expect(list.map((a) => a.key)).toEqual([pr(1).url, "spec:2"])
  })
})

describe("memory is what the project wrote down, without the role settings", () => {
  test("role facts stay in Who runs each role", () => {
    const facts = [
      { key: "release", value: "Friday", by: "atlas", at: 1 },
      { key: "role.coder", value: "codex", by: "jow", at: 2 },
    ]
    expect(memoryOf({ facts }).map((f) => f.key)).toEqual(["release"])
    expect(memoryOf({})).toEqual([])
  })
})
