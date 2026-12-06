// The `inbox` fixture against a fake Mailpit; the adapter resolves the server's URL on each call.
import { mailpit, type MailAdapter } from 'inbox-otp';
import { test, expect } from 'inbox-otp/playwright';
import { type FakeServer } from '../helpers';
import { startMailpit } from '../fakes/mailpit';

let fake: FakeServer;
const lazy: MailAdapter = {
  name: 'fake Mailpit',
  list: (f) => mailpit({ url: fake.url }).list(f),
  get: (id) => mailpit({ url: fake.url }).get(id),
  clear: (f) => mailpit({ url: fake.url }).clear(f),
};

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  fake = await startMailpit();
});
test.afterAll(async () => {
  await fake.close();
});
test.use({ inboxOptions: { adapter: lazy, domain: 'fixture.test' } });

let first = '';

test('each test gets a fresh inbox and reads its code', async ({ inbox }) => {
  first = inbox.address;
  expect(inbox.address).toMatch(/@fixture\.test$/);
  fake.store.simple(inbox.address, 'Code', 'Your code is 135790');
  expect(await inbox.waitForCode({ timeout: 1000 })).toBe('135790');
});

test('the previous inbox was cleared after its test', async ({ inbox }) => {
  expect(inbox.address).not.toBe(first);
  expect(fake.store.messages.filter((m) => m.parsed.to.includes(first))).toEqual([]);
});

test.describe('clearAfter: false', () => {
  test.use({ inboxOptions: { adapter: lazy, clearAfter: false } });
  let kept = '';
  test('leaves the mail', async ({ inbox }) => {
    kept = inbox.address;
    fake.store.simple(inbox.address, 'Keep', 'x');
  });
  test('after the test', () => {
    expect(fake.store.messages.some((m) => m.parsed.to.includes(kept))).toBe(true);
  });
});
