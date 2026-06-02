// Probe several shutdown orderings to find a deterministic repro of the
// "server.stop()/close() hangs after a websocket" bug. Run with the debug build.
const TIMEOUT = 3000;

function withTimeout(p, label) {
  return Promise.race([
    p.then(() => `${label}: RESOLVED`),
    new Promise(r => setTimeout(() => r(`${label}: HANG`), TIMEOUT)),
  ]);
}

// Case A: Bun.serve native WS, server-initiated close, then graceful stop()
async function caseA() {
  let serverWs;
  const server = Bun.serve({
    port: 0,
    fetch(req, s) { if (s.upgrade(req)) return; return new Response("no"); },
    websocket: { open(ws) { serverWs = ws; }, message() {}, close() {} },
  });
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  await new Promise(r => (ws.onopen = r));
  serverWs.close();              // server initiates close
  const res = await withTimeout(server.stop(), "A serverClose+stop()");
  try { server.stop(true); } catch {}
  return res;
}

// Case B: Bun.serve native WS, client-initiated close, then graceful stop()
async function caseB() {
  const server = Bun.serve({
    port: 0,
    fetch(req, s) { if (s.upgrade(req)) return; return new Response("no"); },
    websocket: { open() {}, message() {}, close() {} },
  });
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  await new Promise(r => (ws.onopen = r));
  ws.close();                    // client initiates close
  const res = await withTimeout(server.stop(), "B clientClose+stop()");
  try { server.stop(true); } catch {}
  return res;
}

// Case C: Bun.serve native WS, stop() called while WS still open (no close)
async function caseC() {
  let serverWs;
  const server = Bun.serve({
    port: 0,
    fetch(req, s) { if (s.upgrade(req)) return; return new Response("no"); },
    websocket: { open(ws) { serverWs = ws; }, message() {}, close() {} },
  });
  const ws = new WebSocket(`ws://localhost:${server.port}`);
  await new Promise(r => (ws.onopen = r));
  const stopP = server.stop();   // graceful stop while open
  serverWs.close();              // then close
  const res = await withTimeout(stopP, "C stop()+thenClose");
  try { server.stop(true); } catch {}
  return res;
}

console.log(await caseA());
console.log(await caseB());
console.log(await caseC());
process.exit(0);
