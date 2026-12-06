// MailHog API v2 (list, search) and v1 (read, delete): https://github.com/mailhog/MailHog/blob/master/docs/APIv2.md
import { env } from '../env';
import { decodeHeader, parseAddresses, parseMessage } from '../mime';
import type { MailAdapter, Message, MessageSummary } from '../types';
import { httpClient, type HttpAdapterOptions } from './http';

interface MailhogPath {
  Mailbox: string;
  Domain: string;
}

interface MailhogMessage {
  ID: string;
  From?: MailhogPath | null;
  To?: MailhogPath[] | null;
  Content?: { Headers?: Record<string, string[]> | null; Body?: string } | null;
  Created: string;
  Raw?: { From?: string; To?: string[] | null; Data?: string } | null;
}

const path = (p: MailhogPath) => `${p.Mailbox}@${p.Domain}`;

function header(m: MailhogMessage, name: string): string | undefined {
  const headers = m.Content?.Headers ?? {};
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key]?.[0] : undefined;
}

function recipients(m: MailhogMessage): string[] {
  const all = [
    ...(m.To ?? []).map(path),
    ...(m.Raw?.To ?? []),
    ...parseAddresses(header(m, 'To')),
    ...parseAddresses(header(m, 'Cc')),
  ];
  return [...new Set(all.map((a) => a.toLowerCase()))];
}

function summary(m: MailhogMessage): MessageSummary {
  return {
    id: m.ID,
    from: m.From ? path(m.From) : (m.Raw?.From ?? ''),
    to: recipients(m),
    subject: decodeHeader(header(m, 'Subject') ?? ''),
    date: new Date(m.Created),
  };
}

function rawSource(m: MailhogMessage): string {
  if (m.Raw?.Data) return m.Raw.Data;
  const headers = Object.entries(m.Content?.Headers ?? {}).flatMap(([k, vs]) => vs.map((v) => `${k}: ${v}`));
  return headers.join('\r\n') + '\r\n\r\n' + (m.Content?.Body ?? '');
}

/**
 * MailHog. `url` defaults to `MAILHOG_URL`, then `http://localhost:8025`.
 * Lists through `GET /api/v2/messages` and `GET /api/v2/search?kind=to`, reads `GET /api/v1/messages/{id}`
 * and parses its raw MIME source, and deletes through `DELETE /api/v1/messages[/{id}]`.
 */
export function mailhog(options: HttpAdapterOptions = {}): MailAdapter {
  const http = httpClient('MailHog', options.url ?? env('MAILHOG_URL') ?? 'http://localhost:8025', options);

  async function list(filter: { to?: string } = {}): Promise<MessageSummary[]> {
    const p = filter.to ? `/api/v2/search?kind=to&query=${encodeURIComponent(filter.to)}&limit=250` : '/api/v2/messages?limit=250';
    const res = await http.json<{ items?: MailhogMessage[] | null }>('GET', p);
    return (res.items ?? []).map(summary);
  }

  return {
    name: `MailHog at ${http.base}`,
    list,
    async get(id: string): Promise<Message> {
      const m = await http.json<MailhogMessage>('GET', `/api/v1/messages/${encodeURIComponent(id)}`);
      const parsed = parseMessage(rawSource(m));
      const s = summary(m);
      return { ...s, subject: parsed.subject || s.subject, date: parsed.date ?? s.date, text: parsed.text, html: parsed.html };
    },
    async clear(filter = {}): Promise<void> {
      if (!filter.to) return http.send('DELETE', '/api/v1/messages');
      const to = filter.to.toLowerCase();
      for (const m of await list(filter)) {
        if (m.to.includes(to)) await http.send('DELETE', `/api/v1/messages/${encodeURIComponent(m.id)}`);
      }
    },
  };
}
