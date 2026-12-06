import { test, expect } from '@playwright/test';
import { mailpit, createInbox, waitForMessage } from 'inbox-otp';
import { eml, type FakeServer } from '../helpers';
import { startMailpit } from '../fakes/mailpit';

let fake: FakeServer;
test.beforeEach(async () => {
  fake = await startMailpit();
});
test.afterEach(async () => {
  await fake.close();
});

test('list searches by recipient and maps the summary', async () => {
  fake.store.add(eml('plain-otp.eml'), new Date('2026-12-05T09:14:03Z'));
  fake.store.simple('someone-else@inbox.test', 'Other', 'Hi');
  const list = await mailpit({ url: fake.url }).list({ to: 'test-user@inbox.test' });
  expect(list).toEqual([
    {
      id: 'msg1',
      from: 'no-reply@accounts.example.com',
      to: ['test-user@inbox.test'],
      subject: 'Your sign-in code',
      date: new Date('2026-12-05T09:14:03Z'),
    },
  ]);
  expect(fake.requests[0]!.url).toBe('/api/v1/search?query=addressed%3A%22test-user%40inbox.test%22&limit=50');
});

test('a recipient in Cc or Bcc is found, as Mailpit searches to: in the To header only', async () => {
  const raw = (to: string, cc: string, bcc: string, subject: string) =>
    ['From: app@x.test', `To: ${to}`, `Cc: ${cc}`, `Bcc: ${bcc}`, `Subject: ${subject}`, '', 'Code 123456'].join('\r\n');
  fake.store.add(raw('boss@inbox.test', 'me@inbox.test', 'x@inbox.test', 'Copied'));
  fake.store.add(raw('boss@inbox.test', 'y@inbox.test', 'me@inbox.test', 'Blind'));
  const adapter = mailpit({ url: fake.url });
  expect((await adapter.list({ to: 'me@inbox.test' })).map((m) => m.subject).sort()).toEqual(['Blind', 'Copied']);
  expect(fake.requests[0]!.url).toBe('/api/v1/search?query=addressed%3A%22me%40inbox.test%22&limit=50');
  expect((await waitForMessage(adapter, { to: 'me@inbox.test', subject: 'Copied', timeout: 100 })).subject).toBe('Copied');
});

test('list without a recipient reads the whole mailbox', async () => {
  fake.store.simple('a@inbox.test', 'A', 'x');
  fake.store.simple('b@inbox.test', 'B', 'x');
  expect(await mailpit({ url: fake.url }).list()).toHaveLength(2);
  expect(fake.requests[0]!.url).toBe('/api/v1/messages?limit=50');
});

test('get returns the decoded text and HTML parts', async () => {
  fake.store.add(eml('multipart-qp-magic-link.eml'));
  const m = await mailpit({ url: fake.url }).get('msg1');
  expect(m.subject).toBe('Your magic link ✨');
  expect(m.text).toContain('token=q8Zr2LmX0pT7vKcY4wN9sJ');
  expect(m.html).toContain('<a href="https://example.app/auth/magic');
  expect(m.date.toISOString()).toBe('2026-12-05T11:30:00.000Z');
});

test('clear by recipient deletes that address only, by ID; clear() deletes all', async () => {
  fake.store.simple('a@inbox.test', 'A', 'x');
  fake.store.simple('ba@inbox.test', 'BA', 'x');
  fake.store.simple('b@inbox.test', 'B', 'x');
  const adapter = mailpit({ url: fake.url });
  await adapter.clear({ to: 'A@inbox.test' });
  expect(fake.store.messages.map((m) => m.parsed.subject)).toEqual(['BA', 'B']);
  expect(fake.requests.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/v1/messages', body: '{"IDs":["msg1"]}' });
  const before = fake.requests.length;
  await adapter.clear({ to: 'nobody@inbox.test' });
  expect(fake.requests.slice(before).map((r) => r.method)).toEqual(['GET']);
  expect(fake.store.messages).toHaveLength(2);
  await adapter.clear();
  expect(fake.store.messages).toEqual([]);
  expect(fake.requests.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/v1/messages', body: '' });
});

test('basic auth and extra headers are sent', async () => {
  await mailpit({ url: fake.url + '/', auth: { username: 'ci', password: 's3cret' }, headers: { 'x-test': '1' } }).list();
  expect(fake.requests[0]!.headers['authorization']).toBe('Basic ' + Buffer.from('ci:s3cret').toString('base64'));
  expect(fake.requests[0]!.headers['x-test']).toBe('1');
});

test('credentials in the url are sent as basic auth and kept out of the name and errors', async () => {
  const url = fake.url.replace('http://', 'http://ci:s%40cret@');
  const adapter = mailpit({ url });
  await adapter.list();
  expect(fake.requests[0]!.headers['authorization']).toBe('Basic ' + Buffer.from('ci:s@cret').toString('base64'));
  expect(adapter.name).toBe(`Mailpit at ${fake.url}`);
  expect(String(await adapter.get('missing').catch((e: Error) => e))).not.toContain('cret');
});

test('MAILPIT_URL is the default url', async () => {
  process.env.MAILPIT_URL = fake.url;
  try {
    await mailpit().list();
    expect(fake.requests).toHaveLength(1);
  } finally {
    delete process.env.MAILPIT_URL;
  }
});

test('HTTP errors name the endpoint and status', async () => {
  await expect(mailpit({ url: fake.url }).get('missing')).rejects.toThrow('inbox-otp: Mailpit GET /api/v1/message/missing returned 404 Not Found: Message not found');
});

test('an unreachable server says so', async () => {
  const url = fake.url;
  await fake.close();
  fake = await startMailpit();
  await expect(mailpit({ url }).list()).rejects.toThrow(/inbox-otp: cannot reach Mailpit at http:\/\/127\.0\.0\.1:\d+ \(ECONNREFUSED\)/);
});

test('waitForMessage polls until the message arrives', async () => {
  const inbox = createInbox({ adapter: mailpit({ url: fake.url }), domain: 'inbox.test' });
  setTimeout(() => fake.store.simple(inbox.address, 'Your code', 'Your code is 445566'), 300);
  const started = Date.now();
  const code = await inbox.waitForCode({ timeout: 5000, poll: 50 });
  expect(code).toBe('445566');
  expect(Date.now() - started).toBeGreaterThanOrEqual(250);
  expect(fake.requests.filter((r) => r.method === 'GET' && r.url.startsWith('/api/v1/search')).length).toBeGreaterThan(1);
});

test('waitForMessage with since ignores older mail and returns the newest match', async () => {
  const adapter = mailpit({ url: fake.url });
  fake.store.simple('a@inbox.test', 'Your code', 'Code 111111', new Date('2026-12-05T10:00:00Z'));
  fake.store.simple('a@inbox.test', 'Your code', 'Code 222222', new Date('2026-12-05T10:05:00Z'));
  fake.store.simple('a@inbox.test', 'Welcome', 'Hello', new Date('2026-12-05T10:06:00Z'));
  const m = await waitForMessage(adapter, { to: 'A@inbox.test', subject: 'your CODE', timeout: 100 });
  expect(m.text).toBe('Code 222222');
  await expect(waitForMessage(adapter, { to: 'a@inbox.test', subject: /code/i, since: '2026-12-05T10:05:01Z', timeout: 100 })).rejects.toThrow(
    'inbox-otp: no message to a@inbox.test with subject /code/i since 2026-12-05T10:05:01.000Z within 100ms',
  );
});

test('waitForMessage skips mail to an address that only contains the one asked for', async () => {
  fake.store.simple('admin-user@inbox.test', 'Your code', 'Code 111111');
  await expect(waitForMessage(mailpit({ url: fake.url }), { to: 'user@inbox.test', timeout: 50, poll: 10 })).rejects.toThrow(
    'No messages for that address at all.',
  );
});

test('the timeout error lists what did arrive for the address', async () => {
  const adapter = mailpit({ url: fake.url });
  fake.store.simple('a@inbox.test', 'Welcome to Example', 'Hello', new Date('2026-12-05T10:06:00Z'));
  const err = await waitForMessage(adapter, { to: 'a@inbox.test', subject: 'reset', timeout: 50, poll: 10 }).catch((e: Error) => e);
  expect(String(err)).toContain(`(Mailpit at ${fake.url})`);
  expect(String(err)).toContain('Messages seen for that address:\n  2026-12-05T10:06:00.000Z  "Welcome to Example"');
});
