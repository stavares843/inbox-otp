// The Node side of the Cypress integration, driven the way cy.task drives it: JSON in, JSON out.
import { expect } from '@playwright/test';
import { registerInboxTasks } from 'inbox-otp/cypress/plugin';
import { mailpit } from 'inbox-otp';
import { testWithFake } from '../helpers';
import { startMailpit } from '../fakes/mailpit';

type Tasks = Record<string, (arg: unknown) => unknown>;

const test = testWithFake(startMailpit).extend<{ tasks: Tasks }>({
  tasks: async ({ fake }, use) => {
    const tasks: Tasks = {};
    const on = (event: string, handlers: Tasks) => {
      expect(event).toBe('task');
      Object.assign(tasks, handlers);
    };
    registerInboxTasks(on as never, { adapter: mailpit({ url: fake.url }), domain: 'cy.test' });
    await use(tasks);
  },
});

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

test('registers the five tasks', ({ tasks }) => {
  expect(Object.keys(tasks).sort()).toEqual(['inbox:clearInbox', 'inbox:createInbox', 'inbox:waitForCode', 'inbox:waitForLink', 'inbox:waitForMessage']);
});

test('createInbox returns an address on the configured domain, or the one asked for', ({ tasks }) => {
  expect(tasks['inbox:createInbox']!(null)).toMatch(/^test-.+@cy\.test$/);
  expect(tasks['inbox:createInbox']!({ prefix: 'reset', domain: 'other.test' })).toMatch(/^reset-.+@other\.test$/);
});

test('a RegExp subject survives the JSON trip, and the message date is a string', async ({ fake, tasks }) => {
  fake.store.simple('a@cy.test', 'Your login code', 'Code: 909090');
  const wire = json({ to: 'a@cy.test', subject: { $regexp: 'LOGIN', flags: 'i' }, timeout: 500 });
  const m = (await tasks['inbox:waitForMessage']!(wire)) as { date: unknown; text: string };
  expect(typeof m.date).toBe('string');
  expect(m.text).toBe('Code: 909090');
  expect(await tasks['inbox:waitForCode']!(wire)).toBe('909090');
});

test('waitForLink applies match and unwrap', async ({ fake, tasks }) => {
  fake.store.simple('a@cy.test', 'Link', 'Go: https://t.test/track/click?u=https%3A%2F%2Fapp.test%2Fmagic%3Ft%3D1 or https://app.test/help');
  const link = await tasks['inbox:waitForLink']!(json({ to: 'a@cy.test', unwrap: true, match: { $regexp: 'magic', flags: '' }, timeout: 500 }));
  expect(link).toBe('https://app.test/magic?t=1');
});

test('clearInbox returns null, as cy.task requires a value', async ({ fake, tasks }) => {
  fake.store.simple('a@cy.test', 'A', 'x');
  fake.store.simple('b@cy.test', 'B', 'x');
  expect(await tasks['inbox:clearInbox']!({ to: 'A@cy.test' })).toBeNull();
  expect(fake.store.messages.map((m) => m.parsed.subject)).toEqual(['B']);
  expect(await tasks['inbox:clearInbox']!(null)).toBeNull();
  expect(fake.store.messages).toEqual([]);
});
