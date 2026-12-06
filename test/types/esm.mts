// An ESM consumer: named and default imports from every entry point.
import otp, { createInbox, waitForCode, extractCode, extractLink, extractLinks, mailpit, mailhog, imap, type Inbox, type Message, type MailAdapter } from 'inbox-otp';
import { test, expect, inboxFixtures, type InboxFixtures } from 'inbox-otp/playwright';
import cy, { registerInboxCommands, type CypressMessage } from 'inbox-otp/cypress';
import { registerInboxTasks } from 'inbox-otp/cypress/plugin';
import { test as base } from '@playwright/test';

const adapter: MailAdapter = mailpit({ url: 'http://localhost:8025', auth: { username: 'u', password: 'p' } });
const others: MailAdapter[] = [mailhog(), imap({ host: 'imap.example.com', auth: { user: 'u', pass: 'p' } }), otp.mailpit()];
const inbox: Inbox = createInbox({ adapter, domain: 'inbox.test' });
const code: Promise<string> = inbox.waitForCode({ subject: /code/i, timeout: 10000, length: 6 });
const link: Promise<string> = inbox.waitForLink({ match: '/verify', unwrap: true });
const direct: Promise<string> = waitForCode(adapter, { to: inbox.address, since: new Date(), poll: 250 });
const message: Promise<Message> = inbox.waitForMessage({ filter: (m) => m.html.length > 0 });
const fromMessage: string | null = extractCode({ subject: 's', text: 't' }, { pattern: /(\d+)/ });
const links: string[] = extractLinks('<a href="https://x.test">x</a>', { unwrap: (u) => u });
const one: string | null = extractLink('x');

const mine = base.extend<InboxFixtures>(inboxFixtures);
mine('uses the fixture', async ({ inbox: i }) => {
  expect(i.address).toContain('@');
});
test.use({ inboxOptions: { domain: 'x.test', clearAfter: false } });
test('fixture', async ({ inbox: i, page }) => {
  await page.goto('/');
  const c: string = await i.waitForCode();
  expect(c).toBeTruthy();
});

registerInboxCommands(Cypress);
cy.registerInboxCommands(Cypress);
const onEvents = {} as Cypress.PluginEvents;
registerInboxTasks(onEvents, { adapter, domain: 'cy.test' });
declare const chain: Cypress.Chainable;
const yielded: Cypress.Chainable<CypressMessage> = chain.waitForMessage({ to: 'a@x.test', subject: /x/ });
// @ts-expect-error functions cannot cross cy.task
chain.waitForLink({ to: 'a@x.test', match: (u: string) => u.length > 0 });

export { others, code, link, direct, message, fromMessage, links, one, yielded };
