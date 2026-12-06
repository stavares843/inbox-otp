// A CommonJS consumer: require-style imports from every entry point.
import otp = require('inbox-otp');
import pw = require('inbox-otp/playwright');
import cyp = require('inbox-otp/cypress');
import plugin = require('inbox-otp/cypress/plugin');

const inbox: otp.Inbox = otp.createInbox({ adapter: otp.mailhog({ url: 'http://localhost:8025' }) });
const code: Promise<string> = inbox.waitForCode({ length: 6 });
const parsed: otp.ParsedMessage = otp.parseMessage('Subject: x\r\n\r\ny');
const found: string | null = otp.extractCode(parsed) ?? pw.extractCode('x') ?? cyp.extractCode('y');
const fns = [pw.test, pw.expect, pw.createInbox, cyp.registerInboxCommands, plugin.registerInboxTasks, otp.unwrapTrackingUrl];
const chain = (c: Cypress.Chainable) => c.createInbox().then((address: string) => c.waitForCode({ to: address, timeout: 5000 }));
export { code, found, fns, chain };
