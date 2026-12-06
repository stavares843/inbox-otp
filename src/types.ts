/** A message as every adapter returns it: addresses as plain strings, bodies already decoded. */
export interface Message {
  id: string;
  from: string;
  /** To, Cc and Bcc recipients, as far as the server reports them. */
  to: string[];
  subject: string;
  /** The Date header if the server reports one, else when the server received it. */
  date: Date;
  text: string;
  html: string;
}

/** What a list call returns; `date` is when the server received the message. */
export interface MessageSummary {
  id: string;
  from: string;
  to: string[];
  subject: string;
  date: Date;
}

/** One mail server behind the same three calls. */
export interface MailAdapter {
  readonly name: string;
  /** Recent messages, optionally only those to one address. Order does not matter. */
  list(filter?: { to?: string }): Promise<MessageSummary[]>;
  get(id: string): Promise<Message>;
  /** Delete the messages to one address, or every message when no address is given. */
  clear(filter?: { to?: string }): Promise<void>;
}
