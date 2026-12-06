import { test, expect } from '@playwright/test';
import { mailhog, createInbox, extractLink } from 'inbox-otp';
import { eml, type FakeServer } from '../helpers';
import { startMailhog } from '../fakes/mailhog';

let fake: FakeServer;
test.beforeEach(async () => {
  fake = await startMailhog();
});
test.afterEach(async () => {
  await fake.close();
});

test('list searches kind=to and decodes the subject header', async () => {
  fake.store.add(eml('split-code-base64.eml'), new Date('2026-12-05T11:00:01Z'));
  fake.store.simple('other@inbox.test', 'Other', 'x');
  const list = await mailhog({ url: fake.url }).list({ to: 'test-user@inbox.test' });
  expect(list).toEqual([
    {
      id: 'msg1@mailhog.example',
      from: 'sicherheit@example.de',
      to: ['test-user@inbox.test'],
      subject: 'Ihr Bestätigungscode',
      date: new Date('2026-12-05T11:00:01Z'),
    },
  ]);
  expect(fake.requests[0]!.url).toBe('/api/v2/search?kind=to&query=test-user%40inbox.test&limit=250');
});

test('an empty mailbox (items: null) is an empty list', async () => {
  expect(await mailhog({ url: fake.url }).list()).toEqual([]);
  expect(fake.requests[0]!.url).toBe('/api/v2/messages?limit=250');
});

test('get parses the raw MIME source', async () => {
  fake.store.add(eml('tracked-reset.eml'));
  const m = await mailhog({ url: fake.url }).get('msg1@mailhog.example');
  expect(m.subject).toBe('Reset your password');
  expect(m.text).toContain('Reset your password: https://u123.ct.sendgrid.example/');
  expect(extractLink(m, { unwrap: true })).toBe('https://app.example.net/reset-password?token=r7Kq92xLmP&uid=1842');
  expect(fake.requests[0]!.url).toBe('/api/v1/messages/msg1%40mailhog.example');
});

test('clear by recipient deletes one by one, clear() deletes all', async () => {
  fake.store.simple('a@inbox.test', 'A1', 'x');
  fake.store.simple('a@inbox.test', 'A2', 'x');
  fake.store.simple('b@inbox.test', 'B', 'x');
  const adapter = mailhog({ url: fake.url });
  await adapter.clear({ to: 'a@inbox.test' });
  expect(fake.store.messages.map((m) => m.parsed.subject)).toEqual(['B']);
  expect(fake.requests.filter((r) => r.method === 'DELETE').map((r) => r.url).sort()).toEqual([
    '/api/v1/messages/msg1%40mailhog.example',
    '/api/v1/messages/msg2%40mailhog.example',
  ]);
  await adapter.clear();
  expect(fake.store.messages).toEqual([]);
  expect(fake.requests.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/v1/messages' });
});

test('clear by recipient leaves addresses that only contain it, as kind=to matches substrings', async () => {
  fake.store.simple('a@inbox.test', 'A', 'x');
  fake.store.simple('ba@inbox.test', 'BA', 'x');
  await mailhog({ url: fake.url }).clear({ to: 'a@inbox.test' });
  expect(fake.store.messages.map((m) => m.parsed.subject)).toEqual(['BA']);
});

test('an inbox waits for its link', async () => {
  const inbox = createInbox({ adapter: mailhog({ url: fake.url }), prefix: 'signup' });
  expect(inbox.address).toMatch(/^signup-[a-z0-9]+-[a-z0-9]{6}@inbox\.test$/);
  setTimeout(() => fake.store.simple(inbox.address, 'Confirm', 'Confirm your email: https://app.test/confirm?t=abc'), 100);
  expect(await inbox.waitForLink({ timeout: 3000, poll: 25 })).toBe('https://app.test/confirm?t=abc');
});

test('MAILHOG_URL is the default url', async () => {
  process.env.MAILHOG_URL = fake.url;
  try {
    expect((await mailhog().list()).length).toBe(0);
  } finally {
    delete process.env.MAILHOG_URL;
  }
});
