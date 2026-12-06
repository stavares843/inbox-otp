import { test as base, expect as baseExpect } from '@playwright/test';
import type { Fixtures, PlaywrightTestArgs, PlaywrightTestOptions, PlaywrightWorkerArgs, PlaywrightWorkerOptions } from '@playwright/test';
import * as extract from './extract';
import * as inbox from './inbox';

type Args = PlaywrightTestArgs & PlaywrightTestOptions;
type WorkerArgs = PlaywrightWorkerArgs & PlaywrightWorkerOptions;

// A namespace compiles to a plain `module.exports` object, so CommonJS and bundler consumers see no `__esModule` flag.
namespace inboxOtpPlaywright {
  export type Inbox = inbox.Inbox;
  export type InboxOptions = inbox.InboxOptions;

  export interface InboxFixtures {
    /** Options for every `inbox` in scope; set them with `test.use({ inboxOptions })` or in the config's `use`. */
    inboxOptions: InboxOptions & {
      /** Delete the inbox's messages after the test. Default true. */
      clearAfter?: boolean;
    };
    /** A fresh inbox per test, created on first use. */
    inbox: Inbox;
  }

  /** The fixtures, to merge into your own `test`: `base.extend<InboxFixtures>(inboxFixtures)`. */
  export const inboxFixtures: Fixtures<InboxFixtures, {}, Args, WorkerArgs> = {
    inboxOptions: [{}, { option: true }],
    inbox: async ({ inboxOptions }, use) => {
      const { clearAfter, ...options } = inboxOptions;
      const created = inbox.createInbox(options);
      await use(created);
      if (clearAfter !== false) await created.clear();
    },
  };

  /** `@playwright/test`'s `test` with an `inbox` fixture. */
  export const test = base.extend<InboxFixtures>(inboxFixtures);
  export const expect = baseExpect;
  export const createInbox = inbox.createInbox;
  export const extractCode = extract.extractCode;
  export const extractLinks = extract.extractLinks;
  export const extractLink = extract.extractLink;
}

export = inboxOtpPlaywright;
