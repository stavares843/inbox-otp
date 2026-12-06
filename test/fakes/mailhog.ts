// Emulates the MailHog endpoints the adapter uses. Shapes follow the Go sources the API serialises:
// MailHog-Server api/v2.go (messagesResult: total, count, start, items) and api/v1.go (routes), and
// mailhog/data message.go (Message, Path, Content, SMTPMessage; no json tags, so capitalised keys).
import { startFake, type FakeServer, type StoredMessage } from '../helpers';

function pathOf(address: string) {
  const [mailbox, domain] = address.split('@');
  return { Relays: null, Mailbox: mailbox, Domain: domain, Params: '' };
}

function headersOf(raw: string): Record<string, string[]> {
  const head = raw.split(/\r?\n\r?\n/)[0]!.replace(/\r?\n[ \t]+/g, ' ');
  const out: Record<string, string[]> = {};
  for (const line of head.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) (out[line.slice(0, i)] ??= []).push(line.slice(i + 1).trim());
  }
  return out;
}

function message(m: StoredMessage) {
  const to = m.parsed.to;
  return {
    ID: `${m.id}@mailhog.example`,
    From: pathOf(m.parsed.from),
    To: to.map(pathOf),
    Content: {
      Headers: headersOf(m.raw),
      Body: m.raw.split(/\r?\n\r?\n/).slice(1).join('\r\n\r\n'),
      Size: m.raw.length,
      MIME: null,
    },
    Created: m.created.toISOString(),
    MIME: null,
    Raw: { From: m.parsed.from, To: to, Data: m.raw, Helo: 'localhost' },
  };
}

export function startMailhog(): Promise<FakeServer> {
  return startFake(({ method, url }, store) => {
    const start = Number(url.searchParams.get('start') ?? 0);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 50), 250);
    const page = (items: StoredMessage[]) => ({
      total: items.length,
      count: Math.min(limit, Math.max(0, items.length - start)),
      start,
      items: items.length ? items.slice(start, start + limit).map(message) : null,
    });
    if (url.pathname === '/api/v2/messages' && method === 'GET') return { json: page(store.newestFirst()) };
    if (url.pathname === '/api/v2/search' && method === 'GET') {
      const kind = url.searchParams.get('kind');
      const query = (url.searchParams.get('query') ?? '').toLowerCase();
      if (!['from', 'to', 'containing'].includes(kind ?? '') || !query) return { status: 400 };
      if (kind !== 'to') throw new Error('fake MailHog: only kind=to is emulated');
      return { json: page(store.newestFirst().filter((m) => m.parsed.to.some((a) => a.toLowerCase().includes(query)))) };
    }
    if (url.pathname === '/api/v1/messages' && method === 'DELETE') {
      store.messages = [];
      return {};
    }
    const one = /^\/api\/v1\/messages\/([^/]+)$/.exec(url.pathname);
    if (one) {
      const id = decodeURIComponent(one[1]!);
      const m = store.messages.find((s) => `${s.id}@mailhog.example` === id);
      if (!m) return { status: 404 };
      if (method === 'GET') return { json: message(m) };
      if (method === 'DELETE') {
        store.messages = store.messages.filter((s) => s !== m);
        return {};
      }
    }
    return { status: 404, text: '404 page not found' };
  });
}

export type { FakeServer };
