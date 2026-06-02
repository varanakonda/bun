import 'reflect-metadata';
import { AppModule } from './app.ts';
import { NestFactory } from '@nestjs/core';
import { createClient } from 'graphql-ws';
import WebSocket from 'ws';

const app = await NestFactory.create(AppModule, { logger: false });
await app.listen(0);
const url = await app.getUrl();              // http://[::1]:PORT or http://127.0.0.1:PORT
const port = new URL(url).port;
console.log('server on', port);

const client = createClient({ url: `ws://localhost:${port}/graphql`, webSocketImpl: WebSocket });
const got: any[] = [];

await new Promise<void>((resolve, reject) => {
  client.subscribe(
    { query: 'subscription { createdTodo { id title completed } }' },
    {
      next: (d: any) => { console.log('SUB EVENT', JSON.stringify(d.data)); got.push(d.data); if (got.length >= 2) resolve(); },
      error: (e: any) => { console.log('SUB ERROR', e?.code, e?.reason ?? e?.message ?? JSON.stringify(e)); reject(e); },
      complete: () => console.log('SUB COMPLETE'),
    },
  );
  setTimeout(async () => {
    for (const t of ['buy milk', 'walk dog']) {
      const r = await fetch(`http://localhost:${port}/graphql`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: `mutation { createOneTodo(input:{ todo:{ title: "${t}" } }) { id title } }` }),
      });
      console.log('MUTATION', (await r.text()).slice(0, 140));
    }
  }, 600);
  setTimeout(() => reject(new Error('timeout waiting for sub events')), 9000);
});

console.log('RESULT received', got.length, 'subscription events');
console.log('disposing client...');
await client.dispose();
console.log('closing app...');
const t0 = Date.now();
// Workaround for Bun: force-close lingering upgraded (WebSocket) sockets so
// the underlying http server's graceful close can complete.
await app.close();
console.log('app.close() took', Date.now() - t0, 'ms -> CLEAN');
process.exit(0);
