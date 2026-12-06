import { extractCode, extractLink, type CodeOptions, type LinkOptions } from './extract';
import type { MailAdapter, Message, MessageSummary } from './types';

export interface WaitOptions {
  /** Only messages to this address (To, Cc or Bcc), compared case-insensitively. */
  to?: string;
  /** A substring (case-insensitive) or a pattern the subject must match. */
  subject?: string | RegExp;
  /** Only messages the server received at or after this time. */
  since?: Date | number | string;
  /** Give up after this many milliseconds. Default 30000. */
  timeout?: number;
  /** Ask the server again after this many milliseconds. Default 500. */
  poll?: number;
  /** A last check on the full message; messages it rejects are skipped. */
  filter?: (message: Message) => boolean;
}

function toTime(since: WaitOptions['since']): number | undefined {
  if (since === undefined) return undefined;
  const t = since instanceof Date ? since.getTime() : typeof since === 'number' ? since : Date.parse(since);
  if (Number.isNaN(t)) throw new TypeError(`inbox-otp: invalid since: ${String(since)}`);
  return t;
}

function subjectMatches(subject: string, want: WaitOptions['subject']): boolean {
  if (want === undefined) return true;
  if (typeof want === 'string') return subject.toLowerCase().includes(want.toLowerCase());
  return new RegExp(want.source, want.flags.replace(/[gy]/g, '')).test(subject);
}

function describe(options: WaitOptions): string {
  const parts = [options.to ? `to ${options.to}` : 'to any address'];
  if (options.subject !== undefined) parts.push(`with subject ${typeof options.subject === 'string' ? JSON.stringify(options.subject) : String(options.subject)}`);
  if (options.since !== undefined) parts.push(`since ${new Date(toTime(options.since)!).toISOString()}`);
  if (options.filter) parts.push('accepted by filter()');
  return parts.join(' ');
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Polls the adapter until a message matching every option arrives, and returns the newest one.
 * Throws after `timeout` with what it did see for that address, to tell a wrong filter from no mail.
 */
export async function waitForMessage(adapter: MailAdapter, options: WaitOptions = {}): Promise<Message> {
  const timeout = options.timeout ?? 30000;
  const poll = Math.max(10, options.poll ?? 500);
  const since = toTime(options.since);
  const to = options.to?.toLowerCase();
  const deadline = Date.now() + timeout;
  const loaded = new Map<string, Message>();
  const rejected = new Set<string>();
  let seen: MessageSummary[] = [];
  for (;;) {
    seen = (await adapter.list(to ? { to } : {})).filter((m) => !to || m.to.some((a) => a.toLowerCase() === to));
    const candidates = seen
      .filter((m) => (since === undefined || m.date.getTime() >= since) && subjectMatches(m.subject, options.subject))
      .filter((m) => !rejected.has(m.id))
      .sort((a, b) => b.date.getTime() - a.date.getTime());
    for (const summary of candidates) {
      let message = loaded.get(summary.id);
      if (!message) {
        message = await adapter.get(summary.id);
        loaded.set(summary.id, message);
      }
      if (!options.filter || options.filter(message)) return message;
      rejected.add(summary.id);
    }
    const left = deadline - Date.now();
    if (left <= 0) break;
    await sleep(Math.min(poll, left));
  }
  const listed = seen
    .slice(0, 5)
    .map((m) => `  ${m.date.toISOString()}  ${JSON.stringify(m.subject)}${rejected.has(m.id) ? ' (rejected by filter)' : ''}`);
  throw new Error(
    `inbox-otp: no message ${describe(options)} within ${timeout}ms (${adapter.name}).\n` +
      (listed.length ? `Messages seen${to ? ' for that address' : ''}:\n${listed.join('\n')}` : `No messages${to ? ' for that address' : ''} at all.`),
  );
}

/** Waits for a message that contains a code, and returns the code. */
export async function waitForCode(adapter: MailAdapter, options: WaitOptions & CodeOptions = {}): Promise<string> {
  const filter = (m: Message) => (!options.filter || options.filter(m)) && extractCode(m, options) !== null;
  return extractCode(await waitForMessage(adapter, { ...options, filter }), options)!;
}

/** Waits for a message that contains a link (see `extractLink`), and returns the link. */
export async function waitForLink(adapter: MailAdapter, options: WaitOptions & LinkOptions = {}): Promise<string> {
  const filter = (m: Message) => (!options.filter || options.filter(m)) && extractLink(m, options) !== null;
  return extractLink(await waitForMessage(adapter, { ...options, filter }), options)!;
}
