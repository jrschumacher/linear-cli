## basics

- this is a deno app
- after editing any graphql documents, run `deno task codegen` to get the updated types after it's updated, `const result = await client.request(query, { teamId });` should work and be typed (and not require explicit types)
- graphql/schema.graphql has the graphql schema document for linear's api
- for diagnostics, use `deno check` and `deno lint` (do not use tsc or rely on LSP for this)
- when coloring or styling terminal text, use deno's @std/fmt/colors package
- prefer `foo == null` and `foo != null` over `foo === undefined` and `foo !== undefined`
- import: use dynamic import only when necessary, the static form is preferable
- avoid the typescript `any` type - prefer strict typing, if you can't find a good way to fix a type issue (particularly with graphql data or documents) explain the problem instead of working around it
- for `--json` output, preserve GraphQL field names and nesting instead of inventing CLI-specific JSON shapes
- for paginated `--json` output, preserve connection shape and concatenate `nodes` rather than flattening or renaming fields

## permissions

- deno permissions (--allow-env, --allow-net, etc.) are configured in multiple files that must stay in sync
- see [docs/deno-permissions.md](docs/deno-permissions.md) for the full list of files to update when adding new permissions
- key files: `deno.json` (tasks), `dist-workspace.toml` (release builds), test files

## error handling

- never fail silently - if something goes wrong or a lookup fails, throw an error with a helpful message
- when user-provided input (flags, args) doesn't match expected values, error immediately with guidance on how to fix it
- avoid falling back to defaults when explicit user input is invalid; explicit input should either work or error
- use custom error classes from src/utils/errors.ts:
  - `ValidationError(message, { suggestion })` for bad input
  - `NotFoundError(entityType, identifier)` for missing entities
  - `AuthError(message)` for auth issues
  - `CliError(userMessage, { suggestion, cause })` for others
- wrap command actions in try-catch with `handleError(error, "Failed to <action>")`
- errors display clean messages to stderr with ✗ prefix, stack traces only shown when `LINEAR_DEBUG=1`

## cli flags

- never use the same short flag alias (e.g. `-w`) on both a global option and a command-level option — cliffy resolves global options first, so the command-level alias will be shadowed
- before adding a short flag, grep the codebase for that letter to ensure it's not already in use at a conflicting scope

## identifier flags

Flags that select a Linear entity by identifier (`--project`, `--milestone`, `--team`, `--assignee`, `--state`, etc.) must follow a single shape across every command. Drift here causes silent bugs where the same flag means different things on different subcommands.

### accepted values

An identifier flag accepts exactly **one of three forms**, dispatched by shape:

1. **UUID** — matched by `isLinearUuid()`; used verbatim, no lookup.
2. **Slug ID** — Linear's short stable identifier (e.g. `F-AUTHED-UX-HARDENING`), looked up via the entity's `slugId` field.
3. **Exact unique name** — looked up with `name: { eq: <value> }`. Must resolve to **exactly one** entity. If the lookup returns zero results, throw `NotFoundError` with a suggestion to pass UUID or slug. If it returns more than one, throw `ValidationError` listing the matches and asking the user to disambiguate by UUID or slug.

The base flag must **never** do substring / fuzzy / case-insensitive matching. Silently picking the first match on an ambiguous name is a bug.

### fuzzy / substring matching

When the user genuinely wants to discover by partial name, use a separate flag with a `-search` suffix:

- `--project-search <text>` → `containsIgnoreCase` lookup
- `--milestone-search <text>` → same
- `--team-search <text>` → same

The suffix is `-search`, not `-fuzzy`, because the lookup is substring-contains, not true fuzzy matching, and "search" matches the existing `issue query --search` convention.

Search flags are mutually exclusive with their exact counterpart on the same command: passing both `--project` and `--project-search` is a `ValidationError`.

### shared resolvers

All identifier flags route through helpers in `src/utils/linear.ts`:

- `resolveProjectId(input)` — throws on miss
- `resolveMilestoneId(input, projectId?)` — throws on miss; requires `projectId` for name lookup
- `getTeamIdByKey(input)` and friends
- `isLinearUuid(value)` — shape probe

New commands must call these rather than re-implementing lookup inline. If a resolver doesn't exist for an entity you need, add one here, don't open-code a query in the command file.

### help text convention

Every `--project` / `--milestone` / `--team` option description must end with the canonical phrase **"UUID, slug ID, or name"**. Search flags must say **"substring match against the name"**. Consistent wording lets users predict behavior without reading per-command help.

### implicit-filter hints

When a command applies a default filter that narrows results (e.g. `issue mine` defaults to `assignee.isMe = true`), and the user supplied an explicit scoping flag (`--project`, `--milestone`, `--team`), and the result set is empty, the command must emit a one-line hint to **stderr** (never stdout, never in `--json` output) pointing at the broadening flag. Pattern:

> Note: showing only issues assigned to you. Pass --all-assignees to see all issues in this project/milestone.

This prevents the silent-empty-result class of bug (see issue #223).

### audit checklist

An agent can verify repo-wide compliance with this spec by:

1. `grep -rn '\"--project\"' src/commands/` — every match should resolve via `resolveProjectId` or take a UUID directly. Same for `--milestone`, `--team`, etc.
2. Help text strings for those flags should contain the canonical phrase.
3. No command file should contain its own `gql\`...projects(filter: {name|slugId}\`` lookup — that belongs in `src/utils/linear.ts`.
4. Commands with a hard-coded `isMe` (or similar implicit narrowing filter) should call the hint helper on empty results.

Known gaps as of writing (track and close):

- Resolvers currently grab `nodes[0]` on name lookup rather than erroring on ambiguous matches. Tightening this is a follow-up.
- `--project-search` / `--milestone-search` / `--team-search` are specified above but not yet implemented on every command.


## tests

- tests on commands should mirror the directory structure of the src, e.g.
  - src/commands/issue/issue-view.ts
  - test/commands/issue/issue-view.test.ts
- use `deno task test` instead of `deno test`, use `deno task snapshot` to update snapshots
- use the NO_COLOR variable for snapshot tests so they don't include ansi escape codes
- new feature should get tests
