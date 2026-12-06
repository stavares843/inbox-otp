import cjs from './index.js';

export const {
  createInbox,
  waitForMessage,
  waitForCode,
  waitForLink,
  extractCode,
  extractLinks,
  extractLink,
  unwrapTrackingUrl,
  htmlToText,
  decodeEntities,
  parseMessage,
  mailpit,
  mailhog,
  imap,
} = cjs;
export type {
  Message,
  MessageSummary,
  MailAdapter,
  Inbox,
  InboxOptions,
  WaitOptions,
  CodeOptions,
  LinkOptions,
  MessageLike,
  Source,
  ParsedMessage,
  HttpAdapterOptions,
  ImapOptions,
  ImapClient,
} from './index.js';
export default cjs;
