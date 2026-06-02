# Bun + GraphQL subscriptions (graphql-ws / NestJS `nestjs-query` / Refine)

Reproduction and findings for a Bun bug where a GraphQL **subscription** server
(graphql-ws, as used by Apollo Server, NestJS + `@nestjs-query`, and Refine's
`liveProvider`) would never shut down cleanly: `app.close()` /
`server.stop()` hung forever once a subscription WebSocket had been open.

The native fix lives in a separate branch / PR:

- **Fix + regression tests:** branch `claude/graphql-subscriptions-bug-GfK21`,
  PR **varanakonda/bun#1** — *"server: resolve graceful stop()/close() when a
  WebSocket closes during shutdown"*.

This folder is the **investigation record + runnable reproductions**.

---

## TL;DR

- The full **nestjs-query + graphql-ws** stack *works functionally* under Bun:
  subscriptions are delivered end-to-end.
- The bug was in **graceful shutdown**: `server.stop()` (and, via `node:http`,
  the `Server.close()` callback) hung forever if a WebSocket closed while the
  server was stopping. NestJS `app.close()` therefore never resolved.
- Root cause was entirely inside Bun's native server (`src/runtime/server/`),
  not in user code. Fixed in PR #1.

---

## Root cause (fixed in PR #1)

Two pre-existing defects in Bun's native WebSocket server:

1. A WebSocket `on_close` decremented the active-connection count but never
   re-checked `deinit_if_we_can()`. A `stop()` issued while a socket was still
   open left the "all connections closed" promise pending, and nothing
   re-evaluated it once the socket finally closed.
2. The server-initiated close paths (`ServerWebSocket::close()` / `terminate()`)
   set the `closed` flag *before* the socket's `on_close`, which then skipped
   its own decrement (gated on `!was_closed`). A server-side close — exactly
   what **graphql-ws's server `dispose()`** does — never decremented the count
   at all, so the promise could never resolve.

The fix stores a back-pointer to the owning server on the WebSocket handler and
re-drives `deinit_if_we_can()` after the count is decremented, from both the
client- and server-initiated close paths. See PR #1 for details + tests.

---

## Reproductions

### `standalone/` — minimal, no framework

- `server-stop-hang.mjs` — native `Bun.serve`. Opens a WebSocket, then probes
  three shutdown orderings. On unfixed Bun all three print `HANG`; with the fix
  (PR #1) all three print `RESOLVED`.
- `graphql-ws-hang.mjs` — `node:http` + `ws` + `graphql-ws` server `dispose()`,
  then `httpd.close()`. On unfixed Bun the close callback never fires (`HANG`);
  with the fix it prints `httpd.close CLEAN`. (Needs `bun add graphql-ws ws graphql`.)

```sh
bun standalone/server-stop-hang.mjs
```

### `nestjs/` — the real stack (nestjs-query + graphql-ws)

A minimal NestJS + `@ptc-org/nestjs-query` code-first GraphQL server with
subscriptions, plus an in-process `graphql-ws` client that subscribes and
triggers a mutation.

```sh
cd nestjs
bun install
bun e2e.ts
```

Expected with the fix:

```
SUB EVENT {"createdTodo":{"id":"1","title":"buy milk","completed":false}}
SUB EVENT {"createdTodo":{"id":"2","title":"walk dog","completed":false}}
RESULT received 2 subscription events
app.close() took … ms -> CLEAN
```

On unfixed Bun the subscription events still arrive, but `app.close()` hangs and
the process times out.

---

## Two userspace pitfalls (independent of the Bun fix)

Getting this stack running under Bun also requires avoiding two
non-Bun-specific issues:

1. **Pin `@nestjs/graphql` to `≤ 13.2.0`.** `@nestjs/graphql@13.3.0` added an
   `exports` map (`"./*": "./*"`) that breaks a deep import `nestjs-query` relies
   on (`@nestjs/graphql/dist/schema-builder/storages/lazy-metadata.storage`).
   This fails under **both Node and Bun** — it is not a Bun bug.
2. **Do not use `better-sqlite3`.** It is a native addon that Bun does not
   support (oven-sh/bun#4290). Use a Bun-compatible TypeORM driver — `sql.js`
   (as here), or Postgres/MySQL.

Once the Bun fix (PR #1) is in, the `closeAllConnections()` workaround that was
otherwise needed before `app.close()` is no longer necessary.

---

## Related upstream issues

- oven-sh/bun#6905 — "Bun doesn't support Apollo Server GraphQL subscription"
- oven-sh/bun#7802 — "@apollo/client subscription connection error"
- oven-sh/bun#4290 — better-sqlite3 not supported
