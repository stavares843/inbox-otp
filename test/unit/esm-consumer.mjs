// Run by package.spec.ts: named and default imports of every entry point, by package name.
import otp, { createInbox, extractCode, extractLink, mailpit, mailhog, imap, parseMessage } from 'inbox-otp';
import pw, { test, inboxFixtures } from 'inbox-otp/playwright';
import cy, { registerInboxCommands } from 'inbox-otp/cypress';
import { registerInboxTasks } from 'inbox-otp/cypress/plugin';

console.log(
  [
    typeof createInbox,
    extractCode('Your code is 123456'),
    extractLink('Confirm: https://x.test/c'),
    typeof mailpit,
    typeof mailhog,
    typeof imap,
    typeof parseMessage,
    otp.createInbox === createInbox,
    typeof test.extend,
    typeof inboxFixtures.inbox,
    pw.test === test,
    typeof registerInboxCommands,
    cy.registerInboxCommands === registerInboxCommands,
    typeof registerInboxTasks,
  ].join(','),
);
