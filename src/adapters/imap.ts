// IMAP through imapflow (https://imapflow.com), an optional peer dependency loaded on first use.
import { parseMessage } from '../mime';
import type { MailAdapter, Message, MessageSummary } from '../types';

interface EnvelopeAddress {
  address?: string;
}

interface FetchedMessage {
  uid: number;
  envelope?: { subject?: string; from?: EnvelopeAddress[]; to?: EnvelopeAddress[]; cc?: EnvelopeAddress[]; bcc?: EnvelopeAddress[] };
  internalDate?: Date | string;
  source?: Uint8Array;
}

/** The part of imapflow's `ImapFlow` this adapter calls. */
export interface ImapClient {
  connect(): Promise<unknown>;
  logout(): Promise<unknown>;
  getMailboxLock(path: string): Promise<{ release(): void }>;
  search(query: Record<string, unknown>, options: { uid: true }): Promise<number[] | false>;
  fetch(range: number[], query: Record<string, unknown>, options: { uid: true }): AsyncIterable<FetchedMessage>;
  fetchOne(uid: string, query: Record<string, unknown>, options: { uid: true }): Promise<FetchedMessage | false>;
  messageDelete(range: number[], options: { uid: true }): Promise<unknown>;
}

export interface ImapOptions {
  host?: string;
  /** Default 993. */
  port?: number;
  /** TLS from the start. Default true. */
  secure?: boolean;
  auth?: { user: string; pass: string };
  /** Default `INBOX`. */
  mailbox?: string;
  /** How many of the newest messages to look at per poll. Default 50. */
  limit?: number;
  /** Build the client yourself (custom TLS, OAuth, tests). Each call connects and logs out. */
  client?: () => ImapClient | Promise<ImapClient>;
}

async function defaultClient(options: ImapOptions): Promise<ImapClient> {
  const id = 'imapflow';
  type Ctor = new (config: Record<string, unknown>) => ImapClient;
  let mod: { ImapFlow?: Ctor; default?: { ImapFlow?: Ctor } };
  try {
    mod = (await import(id)) as typeof mod;
  } catch {
    throw new Error('inbox-otp: the IMAP adapter needs the imapflow package: npm install --save-dev imapflow');
  }
  const ImapFlow = mod.ImapFlow ?? mod.default?.ImapFlow;
  if (!ImapFlow) throw new Error('inbox-otp: the imapflow package does not export ImapFlow');
  if (!options.host || !options.auth) throw new TypeError('inbox-otp: imap() needs host and auth');
  return new ImapFlow({
    host: options.host,
    port: options.port ?? 993,
    secure: options.secure ?? true,
    auth: options.auth,
    logger: false,
  });
}

const addresses = (list: EnvelopeAddress[] | undefined) => (list ?? []).map((a) => a.address ?? '').filter(Boolean);

/**
 * Any IMAP mailbox, such as a catch-all domain delivering to one account. Searches the `TO` header,
 * so the address you wait for must appear in To. Each call opens its own connection.
 */
export function imap(options: ImapOptions): MailAdapter {
  const mailbox = options.mailbox ?? 'INBOX';
  const limit = options.limit ?? 50;

  async function session<T>(work: (client: ImapClient) => Promise<T>): Promise<T> {
    const client = await (options.client ? options.client() : defaultClient(options));
    await client.connect();
    try {
      const lock = await client.getMailboxLock(mailbox);
      try {
        return await work(client);
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }
  }

  const search = async (client: ImapClient, to?: string) => (await client.search(to ? { to } : { all: true }, { uid: true })) || [];

  const summaries = async (client: ImapClient, uids: number[]) => {
    const out: MessageSummary[] = [];
    if (!uids.length) return out;
    for await (const m of client.fetch(uids, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
      const e = m.envelope ?? {};
      out.push({
        id: String(m.uid),
        from: addresses(e.from)[0] ?? '',
        to: [...addresses(e.to), ...addresses(e.cc), ...addresses(e.bcc)],
        subject: e.subject ?? '',
        date: new Date(m.internalDate ?? 0),
      });
    }
    return out;
  };

  return {
    name: `IMAP ${options.host ?? '(custom client)'}/${mailbox}`,
    list(filter = {}): Promise<MessageSummary[]> {
      return session(async (client) => summaries(client, (await search(client, filter.to)).slice(-limit)));
    },
    get(id: string): Promise<Message> {
      return session(async (client) => {
        const m = await client.fetchOne(id, { uid: true, source: true, internalDate: true }, { uid: true });
        if (!m || !m.source) throw new Error(`inbox-otp: IMAP message ${id} not found in ${mailbox}`);
        const parsed = parseMessage(m.source);
        return {
          id,
          from: parsed.from,
          to: parsed.to,
          subject: parsed.subject,
          date: parsed.date ?? new Date(m.internalDate ?? 0),
          text: parsed.text,
          html: parsed.html,
        };
      });
    },
    clear(filter = {}): Promise<void> {
      return session(async (client) => {
        let uids = await search(client, filter.to);
        const to = filter.to?.toLowerCase();
        // SEARCH TO matches substrings, so keep the messages actually sent to the address.
        if (to) uids = (await summaries(client, uids)).filter((m) => m.to.some((a) => a.toLowerCase() === to)).map((m) => Number(m.id));
        if (uids.length) await client.messageDelete(uids, { uid: true });
      });
    },
  };
}
