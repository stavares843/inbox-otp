import { mailpit } from './adapters/mailpit';
import { env } from './env';
import type { CodeOptions, LinkOptions } from './extract';
import type { MailAdapter, Message } from './types';
import { waitForCode, waitForLink, waitForMessage, type WaitOptions } from './wait';

export interface InboxOptions {
  /** Where the mail is read. Default: `mailpit()`, which reads `MAILPIT_URL`. */
  adapter?: MailAdapter;
  /** The catch-all domain. Default: `INBOX_OTP_DOMAIN`, then `inbox.test`. */
  domain?: string;
  /** Start of the local part. Default `test`. */
  prefix?: string;
  /** Build the address yourself, such as `me+${id}@gmail.com` for plus addressing. */
  address?: (id: string) => string;
}

export interface Inbox {
  /** A fresh address no other test uses. */
  readonly address: string;
  readonly adapter: MailAdapter;
  waitForMessage(options?: Omit<WaitOptions, 'to'>): Promise<Message>;
  waitForCode(options?: Omit<WaitOptions, 'to'> & CodeOptions): Promise<string>;
  waitForLink(options?: Omit<WaitOptions, 'to'> & LinkOptions): Promise<string>;
  /** Deletes the messages sent to this address. */
  clear(): Promise<void>;
}

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Date.now().toString(36) + '-' + Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** A unique address on a catch-all domain, and the calls to read the mail sent to it. */
export function createInbox(options: InboxOptions = {}): Inbox {
  const adapter = options.adapter ?? mailpit();
  const id = randomId();
  const domain = options.domain ?? env('INBOX_OTP_DOMAIN') ?? 'inbox.test';
  const address = (options.address ? options.address(id) : `${options.prefix ?? 'test'}-${id}@${domain}`).toLowerCase();
  const scoped = <T extends WaitOptions>(o: T | undefined) => ({ ...o, to: address });
  return {
    address,
    adapter,
    waitForMessage: (o) => waitForMessage(adapter, scoped(o)),
    waitForCode: (o) => waitForCode(adapter, scoped(o)),
    waitForLink: (o) => waitForLink(adapter, scoped(o)),
    clear: () => adapter.clear({ to: address }),
  };
}
