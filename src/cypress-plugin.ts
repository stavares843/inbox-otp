/// <reference types="cypress" preserve="true" />
import { mailpit } from './adapters/mailpit';
import { createInbox as create, type InboxOptions } from './inbox';
import { waitForCode, waitForLink, waitForMessage, type WaitOptions } from './wait';
import { fromWire } from './wire';

// A namespace compiles to a plain `module.exports` object, so CommonJS and bundler consumers see no `__esModule` flag.
namespace inboxOtpCypressPlugin {
  export type CypressInboxTaskOptions = InboxOptions;

  /**
   * Registers the tasks behind the `inbox-otp/cypress` commands. Call it in `setupNodeEvents`:
   * `registerInboxTasks(on, { adapter: mailpit({ url }) , domain })`.
   */
  export function registerInboxTasks(on: Cypress.PluginEvents, options: CypressInboxTaskOptions = {}): void {
    const adapter = options.adapter ?? mailpit();
    const wait = (o: unknown) => fromWire(o as Record<string, unknown>) as WaitOptions;
    on('task', {
      'inbox:createInbox': (o: Pick<InboxOptions, 'domain' | 'prefix'> | null) => create({ ...options, ...o, adapter }).address,
      'inbox:waitForMessage': async (o: unknown) => {
        const m = await waitForMessage(adapter, wait(o));
        return { ...m, date: m.date.toISOString() };
      },
      'inbox:waitForCode': (o: unknown) => waitForCode(adapter, wait(o)),
      'inbox:waitForLink': (o: unknown) => waitForLink(adapter, wait(o)),
      'inbox:clearInbox': async (o: { to?: string } | null) => {
        await adapter.clear(o?.to ? { to: o.to.toLowerCase() } : {});
        return null;
      },
    });
  }
}

export = inboxOtpCypressPlugin;
