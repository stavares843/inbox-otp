import fs = require('node:fs');
import path = require('node:path');
import http = require('node:http');
import type { AddressInfo } from 'node:net';
import { test as base } from '@playwright/test';
import { parseMessage, type ParsedMessage } from 'inbox-otp';

export function eml(name: string): Buffer {
  return fs.readFileSync(path.join(__dirname, 'corpus', name));
}

export function load(name: string): ParsedMessage {
  return parseMessage(eml(name));
}

export interface StoredMessage {
  id: string;
  raw: string;
  parsed: ParsedMessage;
  created: Date;
}

/** An in-memory mailbox the fake servers serve from. */
export class Store {
  messages: StoredMessage[] = [];
  private next = 1;

  add(raw: string | Buffer, created = new Date()): StoredMessage {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    const m = { id: `msg${this.next++}`, raw: text, parsed: parseMessage(text), created };
    this.messages.push(m);
    return m;
  }

  /** A minimal message, for tests that only care about addressing and timing. */
  simple(to: string, subject: string, body: string, created = new Date()): StoredMessage {
    return this.add(
      [`From: sender@app.test`, `To: ${to}`, `Subject: ${subject}`, `Date: ${created.toUTCString()}`, 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n'),
      created,
    );
  }

  newestFirst(): StoredMessage[] {
    return [...this.messages].sort((a, b) => b.created.getTime() - a.created.getTime());
  }
}

export interface FakeServer {
  url: string;
  store: Store;
  requests: { method: string; url: string; headers: http.IncomingHttpHeaders; body: string }[];
  close(): Promise<void>;
}

export type Handler = (req: { method: string; url: URL; body: string }, store: Store) => { status?: number; json?: unknown; text?: string };

export async function startFake(handler: Handler): Promise<FakeServer> {
  const store = new Store();
  const requests: FakeServer['requests'] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString('utf8')));
    req.on('end', () => {
      requests.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const out = handler({ method: req.method!, url: new URL(req.url!, 'http://fake'), body }, store);
      res.statusCode = out.status ?? 200;
      if (out.json !== undefined) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(out.json));
      } else {
        res.setHeader('content-type', 'text/plain');
        res.end(out.text ?? '');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    store,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** `test` with a `fake` fixture: a fresh fake server per test, closed after it. */
export function testWithFake(start: () => Promise<FakeServer>) {
  return base.extend<{ fake: FakeServer }>({
    fake: async ({}, use) => {
      const server = await start();
      await use(server);
      await server.close();
    },
  });
}
