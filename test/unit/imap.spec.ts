// The IMAP adapter against an in-memory client with the imapflow method shapes it calls.
import { test, expect } from '@playwright/test';
import { imap, createInbox, type ImapClient } from 'inbox-otp';
import { eml } from '../helpers';

interface Mail {
  uid: number;
  to: string;
  subject: string;
  source: Buffer;
  internalDate: Date;
}

function fakeImap(mails: Mail[]) {
  const calls: string[] = [];
  let open = 0;
  const client = (): ImapClient => ({
    async connect() {
      open++;
      calls.push('connect');
    },
    async logout() {
      open--;
      calls.push('logout');
    },
    async getMailboxLock(path) {
      calls.push(`lock ${path}`);
      return { release: () => calls.push('release') };
    },
    async search(query) {
      calls.push(`search ${JSON.stringify(query)}`);
      const to = query['to'] as string | undefined;
      return mails.filter((m) => !to || m.to.toLowerCase().includes(to.toLowerCase())).map((m) => m.uid);
    },
    async *fetch(range) {
      for (const m of mails.filter((x) => range.includes(x.uid))) {
        yield { uid: m.uid, envelope: { subject: m.subject, from: [{ address: 'sender@app.test' }], to: [{ address: m.to }] }, internalDate: m.internalDate };
      }
    },
    async fetchOne(uid) {
      const m = mails.find((x) => String(x.uid) === uid);
      return m ? { uid: m.uid, source: m.source, internalDate: m.internalDate } : false;
    },
    async messageDelete(range) {
      calls.push(`delete ${range.join(',')}`);
      for (const uid of range) mails.splice(mails.findIndex((m) => m.uid === uid), 1);
      return true;
    },
  });
  return { client, calls, open: () => open };
}

test('list, get and clear through one connection each, released and logged out', async () => {
  const mails: Mail[] = [
    { uid: 7, to: 'test-user@inbox.test', subject: 'Your sign-in code', source: eml('plain-otp.eml'), internalDate: new Date('2026-12-05T09:14:05Z') },
    { uid: 8, to: 'other@inbox.test', subject: 'x', source: Buffer.from('Subject: x\r\n\r\nx'), internalDate: new Date() },
  ];
  const fake = fakeImap(mails);
  const adapter = imap({ client: fake.client, mailbox: 'Tests' });
  expect(await adapter.list({ to: 'test-user@inbox.test' })).toEqual([
    { id: '7', from: 'sender@app.test', to: ['test-user@inbox.test'], subject: 'Your sign-in code', date: new Date('2026-12-05T09:14:05Z') },
  ]);
  const m = await adapter.get('7');
  expect(m.text).toContain('Your verification code is 482913.');
  expect(m.from).toBe('no-reply@accounts.example.com');
  await adapter.clear({ to: 'test-user@inbox.test' });
  expect(mails.map((x) => x.uid)).toEqual([8]);
  expect(fake.calls).toContain('lock Tests');
  expect(fake.calls).toContain('search {"to":"test-user@inbox.test"}');
  expect(fake.calls).toContain('delete 7');
  expect(fake.calls.filter((c) => c === 'release')).toHaveLength(3);
  expect(fake.open()).toBe(0);
});

test('clear deletes the exact address only, as SEARCH TO matches substrings', async () => {
  const mail = (uid: number, to: string): Mail => ({ uid, to, subject: 'x', source: Buffer.from('Subject: x\r\n\r\nx'), internalDate: new Date() });
  const mails = [mail(1, 'user@inbox.test'), mail(2, 'admin-user@inbox.test')];
  const fake = fakeImap(mails);
  await imap({ client: fake.client }).clear({ to: 'User@inbox.test' });
  expect(mails.map((x) => x.to)).toEqual(['admin-user@inbox.test']);
  await imap({ client: fake.client }).clear({ to: 'user@inbox.test' });
  expect(fake.calls.filter((c) => c.startsWith('delete'))).toEqual(['delete 1']);
  expect(fake.open()).toBe(0);
});

test('a missing message is an error, and the connection is still closed', async () => {
  const fake = fakeImap([]);
  await expect(imap({ client: fake.client }).get('99')).rejects.toThrow('inbox-otp: IMAP message 99 not found in INBOX');
  expect(fake.open()).toBe(0);
});

test('an inbox on IMAP with plus addressing', async () => {
  const mails: Mail[] = [];
  const fake = fakeImap(mails);
  const inbox = createInbox({ adapter: imap({ client: fake.client }), address: (id) => `qa+${id}@example.com` });
  expect(inbox.address).toMatch(/^qa\+[a-z0-9-]+@example\.com$/);
  setTimeout(() => {
    const source = Buffer.from(`To: ${inbox.address}\r\nSubject: Code\r\n\r\nYour code is 123987`);
    mails.push({ uid: 1, to: inbox.address, subject: 'Code', source, internalDate: new Date() });
  }, 100);
  expect(await inbox.waitForCode({ timeout: 3000, poll: 25 })).toBe('123987');
});

test('without imapflow installed, the error says what to install', async () => {
  await expect(imap({ host: 'imap.example.com', auth: { user: 'u', pass: 'p' } }).list()).rejects.toThrow(
    'inbox-otp: the IMAP adapter needs the imapflow package: npm install --save-dev imapflow',
  );
});
