import { test, expect } from '@playwright/test';
import { createInbox, waitForCode, waitForMessage, type MailAdapter, type Message } from 'inbox-otp';

function memoryAdapter(messages: Message[]): MailAdapter & { lists: number } {
  const adapter = {
    name: 'memory',
    lists: 0,
    async list(filter: { to?: string } = {}) {
      adapter.lists++;
      return messages.filter((m) => !filter.to || m.to.includes(filter.to)).map(({ text, html, ...s }) => (void text, void html, s));
    },
    async get(id: string) {
      return messages.find((m) => m.id === id)!;
    },
    async clear(filter: { to?: string } = {}) {
      for (let i = messages.length - 1; i >= 0; i--) if (!filter.to || messages[i]!.to.includes(filter.to)) messages.splice(i, 1);
    },
  };
  return adapter;
}

const msg = (id: string, to: string, subject: string, text: string, date = new Date()): Message => ({ id, from: 'app@x.test', to: [to], subject, date, text, html: '' });

test('addresses are unique, lower-case and on the domain', () => {
  const a = createInbox({ adapter: memoryAdapter([]), domain: 'QA.Example.com' });
  const b = createInbox({ adapter: memoryAdapter([]), domain: 'qa.example.com' });
  expect(a.address).toMatch(/^test-[a-z0-9]+-[a-z0-9]{6}@qa\.example\.com$/);
  expect(a.address).not.toBe(b.address);
});

test('INBOX_OTP_DOMAIN is the default domain', () => {
  process.env.INBOX_OTP_DOMAIN = 'catchall.test';
  try {
    expect(createInbox({ adapter: memoryAdapter([]) }).address).toMatch(/@catchall\.test$/);
  } finally {
    delete process.env.INBOX_OTP_DOMAIN;
  }
});

test('waitForCode skips a newer message without a code', async () => {
  const messages = [
    msg('1', 'a@x.test', 'Your code', 'Code 123123', new Date(1000)),
    msg('2', 'a@x.test', 'Welcome!', 'Thanks for joining.', new Date(2000)),
  ];
  expect(await waitForCode(memoryAdapter(messages), { to: 'a@x.test', timeout: 100 })).toBe('123123');
});

test('filter rejects messages and the error says so', async () => {
  const adapter = memoryAdapter([msg('1', 'a@x.test', 'Hello', 'no', new Date(0))]);
  const err = await waitForMessage(adapter, { to: 'a@x.test', filter: (m) => m.text === 'yes', timeout: 30, poll: 10 }).catch((e: Error) => e);
  expect(String(err)).toContain('accepted by filter()');
  expect(String(err)).toContain('"Hello" (rejected by filter)');
});

test('the error for an empty mailbox', async () => {
  const err = await waitForMessage(memoryAdapter([]), { to: 'a@x.test', timeout: 0 }).catch((e: Error) => e);
  expect(String(err)).toBe('Error: inbox-otp: no message to a@x.test within 0ms (memory).\nNo messages for that address at all.');
});

test('an invalid since is a TypeError', async () => {
  await expect(waitForMessage(memoryAdapter([]), { since: 'yesterday' })).rejects.toThrow('inbox-otp: invalid since: yesterday');
});

test('polling stops at the timeout', async () => {
  const adapter = memoryAdapter([]);
  const started = Date.now();
  await expect(waitForMessage(adapter, { timeout: 200, poll: 50 })).rejects.toThrow('within 200ms');
  expect(Date.now() - started).toBeLessThan(600);
  expect(adapter.lists).toBeGreaterThanOrEqual(3);
});

test('clear removes only the inbox mail', async () => {
  const messages: Message[] = [];
  const adapter = memoryAdapter(messages);
  const inbox = createInbox({ adapter });
  messages.push(msg('1', inbox.address, 'A', 'x'), msg('2', 'other@x.test', 'B', 'x'));
  await inbox.clear();
  expect(messages.map((m) => m.id)).toEqual(['2']);
});
