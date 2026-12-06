import { imap as imapAdapter, type ImapClient as ImapClientT, type ImapOptions as ImapOptionsT } from './adapters/imap';
import { mailhog as mailhogAdapter } from './adapters/mailhog';
import { mailpit as mailpitAdapter } from './adapters/mailpit';
import type { HttpAdapterOptions as HttpAdapterOptionsT } from './adapters/http';
import * as extract from './extract';
import * as inbox from './inbox';
import * as mime from './mime';
import type * as types from './types';
import * as wait from './wait';

// A namespace compiles to a plain `module.exports` object, so CommonJS and bundler consumers see no `__esModule` flag.
namespace inboxOtp {
  export type Message = types.Message;
  export type MessageSummary = types.MessageSummary;
  export type MailAdapter = types.MailAdapter;
  export type Inbox = inbox.Inbox;
  export type InboxOptions = inbox.InboxOptions;
  export type WaitOptions = wait.WaitOptions;
  export type CodeOptions = extract.CodeOptions;
  export type LinkOptions = extract.LinkOptions;
  export type MessageLike = extract.MessageLike;
  export type Source = extract.Source;
  export type ParsedMessage = mime.ParsedMessage;
  export type HttpAdapterOptions = HttpAdapterOptionsT;
  export type ImapOptions = ImapOptionsT;
  export type ImapClient = ImapClientT;

  export const createInbox = inbox.createInbox;
  export const waitForMessage = wait.waitForMessage;
  export const waitForCode = wait.waitForCode;
  export const waitForLink = wait.waitForLink;
  export const extractCode = extract.extractCode;
  export const extractLinks = extract.extractLinks;
  export const extractLink = extract.extractLink;
  export const unwrapTrackingUrl = extract.unwrapTrackingUrl;
  export const htmlToText = extract.htmlToText;
  export const decodeEntities = extract.decodeEntities;
  export const parseMessage = mime.parseMessage;
  export const mailpit = mailpitAdapter;
  export const mailhog = mailhogAdapter;
  export const imap = imapAdapter;
}

export = inboxOtp;
