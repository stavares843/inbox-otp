// Emulates the Mailpit v1 API endpoints the adapter uses. Shapes follow the API reference
// (https://mailpit.axllent.org/docs/api-v1/view.html) and server/apiv1 + internal/storage/structs.go at v1.34.1.
import { startFake, type FakeServer, type StoredMessage, type Store } from '../helpers';

const address = (a: string) => ({ Name: '', Address: a });

function recipients(m: StoredMessage, header: string) {
  return (m.parsed.headers[header] ?? []).flatMap((v) => v.match(/[^\s<>,;"]+@[^\s<>,;"]+/g) ?? []).map(address);
}

function summary(m: StoredMessage) {
  return {
    ID: m.id,
    MessageID: `${m.id}@fake`,
    Read: false,
    From: address(m.parsed.from),
    To: recipients(m, 'to'),
    Cc: recipients(m, 'cc'),
    Bcc: recipients(m, 'bcc'),
    ReplyTo: recipients(m, 'reply-to'),
    Subject: m.parsed.subject,
    Created: m.created.toISOString(),
    Username: '',
    Tags: [],
    Size: m.raw.length,
    Attachments: 0,
    Snippet: (m.parsed.text || m.parsed.html).slice(0, 250),
  };
}

function list(store: Store, messages: StoredMessage[], start: number, limit: number) {
  return {
    total: store.messages.length,
    unread: store.messages.length,
    count: Math.min(limit, messages.length),
    messages_count: messages.length,
    messages_unread: messages.length,
    start,
    tags: [],
    messages: messages.slice(start, start + limit).map(summary),
  };
}

// As internal/storage/search.go: to: is a substring match on the To header only, addressed: on From, To, Cc, Bcc and Reply-To.
function search(store: Store, query: string): StoredMessage[] {
  const m = /^(to|addressed):"([^"]+)"$/.exec(query.trim());
  if (!m) throw new Error(`fake Mailpit: unsupported query ${query}`);
  const term = m[2]!.toLowerCase();
  const fields = m[1] === 'to' ? ['to'] : ['from', 'to', 'cc', 'bcc', 'reply-to'];
  return store.newestFirst().filter((s) => fields.some((f) => recipients(s, f).some((a) => a.Address.toLowerCase().includes(term))));
}

export function startMailpit(): Promise<FakeServer> {
  return startFake(({ method, url, body }, store) => {
    const start = Number(url.searchParams.get('start') ?? 0);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    if (url.pathname === '/api/v1/messages' && method === 'GET') return { json: list(store, store.newestFirst(), start, limit) };
    if (url.pathname === '/api/v1/search' && method === 'GET') {
      const query = url.searchParams.get('query') ?? '';
      if (!query.trim()) return { status: 400, text: 'Error: no search query' };
      return { json: list(store, search(store, query), start, limit) };
    }
    if (url.pathname === '/api/v1/messages' && method === 'DELETE') {
      const ids: string[] = body ? (JSON.parse(body) as { IDs?: string[] }).IDs ?? [] : [];
      store.messages = ids.length ? store.messages.filter((m) => !ids.includes(m.id)) : [];
      return { text: 'ok' };
    }
    if (url.pathname === '/api/v1/search' && method === 'DELETE') {
      const gone = new Set(search(store, url.searchParams.get('query') ?? '').map((m) => m.id));
      store.messages = store.messages.filter((m) => !gone.has(m.id));
      return { text: 'ok' };
    }
    const one = /^\/api\/v1\/message\/([^/]+)$/.exec(url.pathname);
    if (one && method === 'GET') {
      const m = store.messages.find((s) => s.id === decodeURIComponent(one[1]!));
      if (!m) return { status: 404, text: 'Message not found' };
      const s = summary(m);
      return {
        json: {
          ID: s.ID,
          MessageID: s.MessageID,
          From: s.From,
          To: s.To,
          Cc: s.Cc,
          Bcc: s.Bcc,
          ReplyTo: s.ReplyTo,
          ReturnPath: m.parsed.from,
          Subject: s.Subject,
          ListUnsubscribe: { Header: '', Links: [], Errors: '', HeaderPost: '' },
          Date: (m.parsed.date ?? m.created).toISOString(),
          Tags: [],
          Username: '',
          Text: m.parsed.text,
          HTML: m.parsed.html,
          Size: s.Size,
          Inline: [],
          Attachments: [],
        },
      };
    }
    return { status: 404, text: '404 page not found' };
  });
}
