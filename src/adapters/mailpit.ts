// Mailpit REST API v1: https://mailpit.axllent.org/docs/api-v1/
import { env } from '../env';
import type { MailAdapter, Message, MessageSummary } from '../types';
import { httpClient, type HttpAdapterOptions } from './http';

interface MailpitAddress {
  Name?: string;
  Address: string;
}

interface MailpitSummary {
  ID: string;
  From?: MailpitAddress | null;
  To?: MailpitAddress[] | null;
  Cc?: MailpitAddress[] | null;
  Bcc?: MailpitAddress[] | null;
  Subject?: string;
  Created: string;
}

interface MailpitMessage extends Omit<MailpitSummary, 'Created'> {
  Date: string;
  Text?: string;
  HTML?: string;
}

const addresses = (m: Omit<MailpitSummary, 'Created'>) =>
  [...(m.To ?? []), ...(m.Cc ?? []), ...(m.Bcc ?? [])].map((a) => a.Address);

// to: matches the To header only; addressed: also covers Cc and Bcc (and From, which the wait loop filters out). Mailpit 1.18+.
const search = (to: string) => encodeURIComponent(`addressed:"${to}"`);

/**
 * Mailpit. `url` defaults to `MAILPIT_URL`, then `http://localhost:8025`.
 * Lists through `GET /api/v1/messages` and `GET /api/v1/search?query=addressed:"..."`, reads through
 * `GET /api/v1/message/{ID}` (which marks it read) and deletes through `DELETE /api/v1/search` or `/api/v1/messages`.
 */
export function mailpit(options: HttpAdapterOptions = {}): MailAdapter {
  const http = httpClient('Mailpit', options.url ?? env('MAILPIT_URL') ?? 'http://localhost:8025', options);
  return {
    name: `Mailpit at ${http.base}`,
    async list(filter = {}): Promise<MessageSummary[]> {
      const path = filter.to ? `/api/v1/search?query=${search(filter.to)}&limit=50` : '/api/v1/messages?limit=50';
      const res = await http.json<{ messages?: MailpitSummary[] | null }>('GET', path);
      return (res.messages ?? []).map((m) => ({
        id: m.ID,
        from: m.From?.Address ?? '',
        to: addresses(m),
        subject: m.Subject ?? '',
        date: new Date(m.Created),
      }));
    },
    async get(id: string): Promise<Message> {
      const m = await http.json<MailpitMessage>('GET', `/api/v1/message/${encodeURIComponent(id)}`);
      return {
        id: m.ID,
        from: m.From?.Address ?? '',
        to: addresses(m),
        subject: m.Subject ?? '',
        date: new Date(m.Date),
        text: m.Text ?? '',
        html: m.HTML ?? '',
      };
    },
    async clear(filter = {}): Promise<void> {
      if (filter.to) await http.send('DELETE', `/api/v1/search?query=${search(filter.to)}`);
      else await http.send('DELETE', '/api/v1/messages');
    },
  };
}
