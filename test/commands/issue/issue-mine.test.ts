import { snapshotTest as cliffySnapshotTest } from "@cliffy/testing"
import { assertEquals } from "@std/assert"
import { getColorEnabled, setColorEnabled } from "@std/fmt/colors"
import { stub } from "@std/testing/mock"
import { mineCommand } from "../../../src/commands/issue/issue-mine.ts"
import {
  commonDenoArgs,
  setupMockLinearServer,
} from "../../utils/test-helpers.ts"

// Test help output
await cliffySnapshotTest({
  name: "Issue Mine Command - Help Text",
  meta: import.meta,
  colors: false,
  args: ["--help"],
  denoArgs: commonDenoArgs,
  async fn() {
    await mineCommand.parse()
  },
})

Deno.test("Issue Mine Command - Filter By Label", async () => {
  const fixedNow = new Date("2026-03-30T10:00:00.000Z")
  const RealDate = Date
  const originalColorEnabled = getColorEnabled()
  class MockDate extends RealDate {
    constructor(value?: string | number | Date) {
      super(value == null ? fixedNow.toISOString() : value)
    }

    static override now(): number {
      return fixedNow.getTime()
    }
  }
  globalThis.Date = MockDate as DateConstructor
  setColorEnabled(false)

  const { cleanup } = await setupMockLinearServer([
    {
      queryName: "GetTeamIdByKey",
      variables: { team: "ENG" },
      response: {
        data: {
          teams: {
            nodes: [{ id: "team-eng-id" }],
          },
        },
      },
    },
    {
      queryName: "GetIssuesForState",
      response: {
        data: {
          issues: {
            nodes: [
              {
                id: "issue-1",
                identifier: "ENG-101",
                title: "Fix login bug",
                priority: 1,
                estimate: 3,
                assignee: { initials: "MC" },
                state: {
                  id: "state-1",
                  name: "In Progress",
                  color: "#f2c94c",
                  type: "started",
                },
                labels: {
                  nodes: [{
                    id: "label-1",
                    name: "Bug",
                    color: "#eb5757",
                  }],
                },
                inverseRelations: { nodes: [] },
                updatedAt: "2026-03-13T10:00:00.000Z",
              },
            ],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  ], { LINEAR_TEAM_ID: "ENG", LINEAR_ISSUE_SORT: "priority", NO_COLOR: "true" })

  const logs: string[] = []
  const logStub = stub(console, "log", (...args: unknown[]) => {
    logs.push(args.map(String).join(" "))
  })

  try {
    await mineCommand.parse([
      "--label",
      "Bug",
      "--team",
      "ENG",
      "--sort",
      "priority",
    ])

    assertEquals(
      logs.join("\n") + "\n",
      "◌   ID      TITLE         LABELS B E STATE       UPDATED    \n" +
        "⚠⚠⚠ ENG-101 Fix login bug Bug      3 In Progress 17 days ago\n",
    )
  } finally {
    logStub.restore()
    globalThis.Date = RealDate
    setColorEnabled(originalColorEnabled)
    await cleanup()
  }
})

Deno.test("Issue Mine Command - Shows Blocked Indicator", async () => {
  const fixedNow = new Date("2026-03-30T10:00:00.000Z")
  const RealDate = Date
  const originalColorEnabled = getColorEnabled()
  class MockDate extends RealDate {
    constructor(value?: string | number | Date) {
      super(value == null ? fixedNow.toISOString() : value)
    }

    static override now(): number {
      return fixedNow.getTime()
    }
  }
  globalThis.Date = MockDate as DateConstructor
  setColorEnabled(false)

  const baseState = {
    id: "state-1",
    name: "Todo",
    color: "#e2e2e2",
    type: "unstarted",
  }

  const { cleanup } = await setupMockLinearServer([
    {
      queryName: "GetTeamIdByKey",
      variables: { team: "ENG" },
      response: { data: { teams: { nodes: [{ id: "team-eng-id" }] } } },
    },
    {
      queryName: "GetIssuesForState",
      response: {
        data: {
          issues: {
            nodes: [
              {
                id: "issue-blocked-by-open",
                identifier: "ENG-200",
                title: "Blocked by open issue",
                priority: 0,
                estimate: null,
                assignee: { initials: "MC" },
                state: baseState,
                labels: { nodes: [] },
                inverseRelations: {
                  nodes: [
                    {
                      id: "rel-1",
                      type: "blocks",
                      issue: {
                        id: "blocker-open",
                        identifier: "ENG-100",
                        state: { type: "started" },
                      },
                    },
                  ],
                },
                updatedAt: "2026-03-29T10:00:00.000Z",
              },
              {
                id: "issue-blocked-by-done",
                identifier: "ENG-201",
                title: "Blocker completed",
                priority: 0,
                estimate: null,
                assignee: { initials: "MC" },
                state: baseState,
                labels: { nodes: [] },
                inverseRelations: {
                  nodes: [
                    {
                      id: "rel-2",
                      type: "blocks",
                      issue: {
                        id: "blocker-done",
                        identifier: "ENG-101",
                        state: { type: "completed" },
                      },
                    },
                  ],
                },
                updatedAt: "2026-03-29T10:00:00.000Z",
              },
              {
                id: "issue-unrelated-relation",
                identifier: "ENG-202",
                title: "Has only related relation",
                priority: 0,
                estimate: null,
                assignee: { initials: "MC" },
                state: baseState,
                labels: { nodes: [] },
                inverseRelations: {
                  nodes: [
                    {
                      id: "rel-3",
                      type: "related",
                      issue: {
                        id: "rel-other",
                        identifier: "ENG-102",
                        state: { type: "started" },
                      },
                    },
                  ],
                },
                updatedAt: "2026-03-29T10:00:00.000Z",
              },
            ],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  ], { LINEAR_TEAM_ID: "ENG", LINEAR_ISSUE_SORT: "priority", NO_COLOR: "true" })

  const logs: string[] = []
  const logStub = stub(console, "log", (...args: unknown[]) => {
    logs.push(args.map(String).join(" "))
  })

  try {
    await mineCommand.parse(["--team", "ENG", "--sort", "priority"])

    const output = logs.join("\n")
    // ENG-200 is blocked by an open issue → indicator present.
    // ENG-201's blocker is completed → not shown.
    // ENG-202 has only a "related" relation → not shown.
    const eng200 = output.split("\n").find((l) => l.includes("ENG-200"))!
    const eng201 = output.split("\n").find((l) => l.includes("ENG-201"))!
    const eng202 = output.split("\n").find((l) => l.includes("ENG-202"))!

    assertEquals(eng200.includes("⊘"), true)
    assertEquals(eng201.includes("⊘"), false)
    assertEquals(eng202.includes("⊘"), false)
  } finally {
    logStub.restore()
    globalThis.Date = RealDate
    setColorEnabled(originalColorEnabled)
    await cleanup()
  }
})

function makeIssue(id: string, identifier: string, title: string) {
  return {
    id,
    identifier,
    title,
    priority: 0,
    estimate: null,
    assignee: { initials: "AB" },
    state: {
      id: "state-1",
      name: "Todo",
      color: "#e2e2e2",
      type: "unstarted",
    },
    labels: { nodes: [] },
    inverseRelations: { nodes: [] },
    updatedAt: "2026-03-29T10:00:00.000Z",
  }
}

Deno.test("Issue Mine Command - -A broadens to all assignees", async () => {
  const originalColorEnabled = getColorEnabled()
  setColorEnabled(false)

  let capturedFilter: Record<string, unknown> | null = null
  const { server, cleanup } = await setupMockLinearServer([
    {
      queryName: "GetIssuesForState",
      response: {
        data: {
          issues: {
            nodes: [makeIssue("i1", "ENG-1", "Issue 1")],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  ], { LINEAR_TEAM_ID: "ENG", LINEAR_ISSUE_SORT: "priority", NO_COLOR: "true" })

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body as string | undefined
    if (body != null) {
      const parsed = JSON.parse(body) as {
        query: string
        variables: { filter?: Record<string, unknown> }
      }
      if (parsed.query.includes("GetIssuesForState")) {
        capturedFilter = parsed.variables.filter ?? null
      }
    }
    return await originalFetch(input, init)
  }) as typeof fetch

  const logStub = stub(console, "log", () => {})
  try {
    await mineCommand.parse(["--team", "ENG", "--sort", "priority", "-A"])
    const filter = capturedFilter as unknown as { assignee?: unknown } | null
    assertEquals(filter?.assignee, undefined)
  } finally {
    logStub.restore()
    globalThis.fetch = originalFetch
    setColorEnabled(originalColorEnabled)
    await cleanup()
    void server
  }
})

Deno.test("Issue Mine Command - --assignee filters to that user", async () => {
  const originalColorEnabled = getColorEnabled()
  setColorEnabled(false)

  let capturedFilter: Record<string, unknown> | null = null
  const { cleanup } = await setupMockLinearServer([
    {
      queryName: "LookupUser",
      variables: { input: "alice" },
      response: {
        data: {
          users: {
            nodes: [{
              id: "user-alice",
              email: "alice@x.com",
              displayName: "alice",
              name: "Alice",
            }],
          },
        },
      },
    },
    {
      queryName: "GetIssuesForState",
      response: {
        data: {
          issues: {
            nodes: [makeIssue("i1", "ENG-1", "Alice's issue")],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  ], { LINEAR_TEAM_ID: "ENG", LINEAR_ISSUE_SORT: "priority", NO_COLOR: "true" })

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body as string | undefined
    if (body != null) {
      const parsed = JSON.parse(body) as {
        query: string
        variables: { filter?: Record<string, unknown> }
      }
      if (parsed.query.includes("GetIssuesForState")) {
        capturedFilter = parsed.variables.filter ?? null
      }
    }
    return await originalFetch(input, init)
  }) as typeof fetch

  const logStub = stub(console, "log", () => {})
  try {
    await mineCommand.parse([
      "--team",
      "ENG",
      "--sort",
      "priority",
      "--assignee",
      "alice",
    ])
    const filter = capturedFilter as unknown as {
      assignee?: { id?: { eq?: string } }
    } | null
    assertEquals(filter?.assignee?.id?.eq, "user-alice")
  } finally {
    logStub.restore()
    globalThis.fetch = originalFetch
    setColorEnabled(originalColorEnabled)
    await cleanup()
  }
})

Deno.test("Issue Mine Command - --unassigned filters to unassigned", async () => {
  const originalColorEnabled = getColorEnabled()
  setColorEnabled(false)

  let capturedFilter: Record<string, unknown> | null = null
  const { cleanup } = await setupMockLinearServer([
    {
      queryName: "GetIssuesForState",
      response: {
        data: {
          issues: {
            nodes: [makeIssue("i1", "ENG-1", "Orphan")],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
    },
  ], { LINEAR_TEAM_ID: "ENG", LINEAR_ISSUE_SORT: "priority", NO_COLOR: "true" })

  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body as string | undefined
    if (body != null) {
      const parsed = JSON.parse(body) as {
        query: string
        variables: { filter?: Record<string, unknown> }
      }
      if (parsed.query.includes("GetIssuesForState")) {
        capturedFilter = parsed.variables.filter ?? null
      }
    }
    return await originalFetch(input, init)
  }) as typeof fetch

  const logStub = stub(console, "log", () => {})
  try {
    await mineCommand.parse([
      "--team",
      "ENG",
      "--sort",
      "priority",
      "--unassigned",
    ])
    const filter = capturedFilter as unknown as {
      assignee?: { null?: boolean }
    } | null
    assertEquals(filter?.assignee?.null, true)
  } finally {
    logStub.restore()
    globalThis.fetch = originalFetch
    setColorEnabled(originalColorEnabled)
    await cleanup()
  }
})

function projectMilestoneMocks() {
  return [
    {
      queryName: "GetProjectIdByName",
      variables: { name: "Apollo" },
      response: { data: { projects: { nodes: [{ id: "project-apollo" }] } } },
    },
    {
      queryName: "GetProjectMilestonesForLookup",
      variables: { projectId: "project-apollo" },
      response: {
        data: {
          project: {
            projectMilestones: {
              nodes: [{ id: "milestone-1", name: "M1" }],
            },
          },
        },
      },
    },
  ]
}

Deno.test(
  "Issue Mine Command - empty project/milestone result prints hint to stderr",
  async () => {
    const originalColorEnabled = getColorEnabled()
    setColorEnabled(false)

    const { cleanup } = await setupMockLinearServer([
      ...projectMilestoneMocks(),
      {
        queryName: "GetIssuesForState",
        response: {
          data: {
            issues: {
              nodes: [],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      },
    ], {
      LINEAR_TEAM_ID: "ENG",
      LINEAR_ISSUE_SORT: "priority",
      NO_COLOR: "true",
    })

    const logs: string[] = []
    const errs: string[] = []
    const logStub = stub(console, "log", (...args: unknown[]) => {
      logs.push(args.map(String).join(" "))
    })
    const errStub = stub(console, "error", (...args: unknown[]) => {
      errs.push(args.map(String).join(" "))
    })
    try {
      await mineCommand.parse([
        "--team",
        "ENG",
        "--sort",
        "priority",
        "--project",
        "Apollo",
        "--milestone",
        "M1",
      ])

      assertEquals(logs.join("\n"), "No issues found.")
      const stderr = errs.join("\n")
      assertEquals(
        stderr.includes(
          "showing only issues assigned to you. Pass --all-assignees",
        ),
        true,
      )
      // Hint must not appear on stdout.
      assertEquals(logs.join("\n").includes("--all-assignees"), false)
    } finally {
      logStub.restore()
      errStub.restore()
      setColorEnabled(originalColorEnabled)
      await cleanup()
    }
  },
)

Deno.test(
  "Issue Mine Command - -A with project/milestone returns issues, no hint",
  async () => {
    const originalColorEnabled = getColorEnabled()
    setColorEnabled(false)

    const { cleanup } = await setupMockLinearServer([
      ...projectMilestoneMocks(),
      {
        queryName: "GetIssuesForState",
        response: {
          data: {
            issues: {
              nodes: [makeIssue("i1", "ENG-9", "Found it")],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      },
    ], {
      LINEAR_TEAM_ID: "ENG",
      LINEAR_ISSUE_SORT: "priority",
      NO_COLOR: "true",
    })

    const logs: string[] = []
    const errs: string[] = []
    const logStub = stub(console, "log", (...args: unknown[]) => {
      logs.push(args.map(String).join(" "))
    })
    const errStub = stub(console, "error", (...args: unknown[]) => {
      errs.push(args.map(String).join(" "))
    })
    try {
      await mineCommand.parse([
        "--team",
        "ENG",
        "--sort",
        "priority",
        "--project",
        "Apollo",
        "--milestone",
        "M1",
        "-A",
      ])
      assertEquals(logs.join("\n").includes("ENG-9"), true)
      assertEquals(errs.join("\n").includes("--all-assignees"), false)
    } finally {
      logStub.restore()
      errStub.restore()
      setColorEnabled(originalColorEnabled)
      await cleanup()
    }
  },
)

Deno.test(
  "Issue Mine Command - hint never written to stdout",
  async () => {
    const originalColorEnabled = getColorEnabled()
    setColorEnabled(false)

    const { cleanup } = await setupMockLinearServer([
      ...projectMilestoneMocks(),
      {
        queryName: "GetIssuesForState",
        response: {
          data: {
            issues: {
              nodes: [],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      },
    ], {
      LINEAR_TEAM_ID: "ENG",
      LINEAR_ISSUE_SORT: "priority",
      NO_COLOR: "true",
    })

    const logs: string[] = []
    const logStub = stub(console, "log", (...args: unknown[]) => {
      logs.push(args.map(String).join(" "))
    })
    const errStub = stub(console, "error", () => {})
    try {
      await mineCommand.parse([
        "--team",
        "ENG",
        "--sort",
        "priority",
        "--project",
        "Apollo",
        "--milestone",
        "M1",
      ])
      assertEquals(logs.join("\n").includes("--all-assignees"), false)
      assertEquals(logs.join("\n").includes("assigned to you"), false)
    } finally {
      logStub.restore()
      errStub.restore()
      setColorEnabled(originalColorEnabled)
      await cleanup()
    }
  },
)
