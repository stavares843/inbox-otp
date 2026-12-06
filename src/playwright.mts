import cjs from './playwright.js';

export const { test, expect, inboxFixtures, createInbox, extractCode, extractLinks, extractLink } = cjs;
export type { Inbox, InboxOptions, InboxFixtures } from './playwright.js';
export default cjs;
