/// <reference types="cypress" preserve="true" />
import * as extract from './extract';
import type { CodeOptions, LinkOptions } from './extract';
import type { InboxOptions } from './inbox';
import type { Message } from './types';
import type { WaitOptions } from './wait';
import { toWire } from './wire';

const TASK_MARGIN = 10000;

// A namespace compiles to a plain `module.exports` object, so CommonJS and bundler consumers see no `__esModule` flag.
namespace inboxOtpCypress {
  /** A message as `cy.waitForMessage` yields it: the date is an ISO string after the trip through `cy.task`. */
  export type CypressMessage = Omit<Message, 'date'> & { date: string };
  /** Wait options in Cypress: `to` is required and nothing can be a function. */
  export type CypressWaitOptions = Omit<WaitOptions, 'filter' | 'to'> & { to: string };
  export type CypressCodeOptions = CypressWaitOptions & CodeOptions;
  export type CypressLinkOptions = CypressWaitOptions & Omit<LinkOptions, 'match' | 'unwrap'> & { match?: string | RegExp; unwrap?: boolean };
  export type CypressInboxOptions = Pick<InboxOptions, 'domain' | 'prefix'>;

  /** Adds the inbox commands. Runs on load inside Cypress; exported to register explicitly. */
  export function registerInboxCommands(Cy: Cypress.Cypress): void {
    const wait = <T>(task: string, options: CypressWaitOptions) => {
      if (!options || !options.to) throw new TypeError(`inbox-otp: cy.${task} needs { to: address }`);
      return cy.task<T>(`inbox:${task}`, toWire(options as unknown as Record<string, unknown>), {
        timeout: (options.timeout ?? 30000) + TASK_MARGIN,
        log: false,
      });
    };
    Cy.Commands.add('createInbox', (options?: CypressInboxOptions) =>
      cy.task<string>('inbox:createInbox', options ?? {}, { log: false }).then((address) => {
        Cy.log({ name: 'createInbox', message: String(address) });
        return address as string;
      }),
    );
    Cy.Commands.add('waitForMessage', (options: CypressWaitOptions) => wait<CypressMessage>('waitForMessage', options));
    Cy.Commands.add('waitForCode', (options: CypressCodeOptions) =>
      wait<string>('waitForCode', options).then((code) => {
        Cy.log({ name: 'waitForCode', message: String(code) });
        return code;
      }),
    );
    Cy.Commands.add('waitForLink', (options: CypressLinkOptions) => wait<string>('waitForLink', options));
    Cy.Commands.add('clearInbox', (options?: { to?: string }) => cy.task<null>('inbox:clearInbox', options ?? {}, { log: false }));
  }

  export const extractCode = extract.extractCode;
  export const extractLinks = extract.extractLinks;
  export const extractLink = extract.extractLink;
}

if (typeof Cypress !== 'undefined' && Cypress.Commands) inboxOtpCypress.registerInboxCommands(Cypress);

declare global {
  namespace Cypress {
    interface Chainable<Subject = any> {
      /** A fresh address on the catch-all domain, created by the task registered in setupNodeEvents. */
      createInbox(options?: inboxOtpCypress.CypressInboxOptions): Chainable<string>;
      /** Waits for the newest message matching the options. */
      waitForMessage(options: inboxOtpCypress.CypressWaitOptions): Chainable<inboxOtpCypress.CypressMessage>;
      /** Waits for a message with a one-time code and yields the code. */
      waitForCode(options: inboxOtpCypress.CypressCodeOptions): Chainable<string>;
      /** Waits for a message with a link and yields the link. */
      waitForLink(options: inboxOtpCypress.CypressLinkOptions): Chainable<string>;
      /** Deletes the messages to one address, or every message without `to`. */
      clearInbox(options?: { to?: string }): Chainable<null>;
    }
  }
}

export = inboxOtpCypress;
