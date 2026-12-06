/** A raw RFC 5322 message reduced to what the extractors need. */
export interface ParsedMessage {
  /** Lower-cased header names; repeated headers keep every value, decoded. */
  headers: Record<string, string[]>;
  subject: string;
  from: string;
  to: string[];
  date?: Date;
  text: string;
  html: string;
}

interface Entity {
  headers: Record<string, string[]>;
  body: string;
}

const EMAIL = /[^\s<>(),;:"'[\]]+@[^\s<>(),;:"'[\]]+\.[^\s<>(),;:"'[\]]+/g;

function splitEntity(raw: string): Entity {
  const lead = /^\r?\n/.exec(raw);
  if (lead) return { headers: {}, body: raw.slice(lead[0].length) };
  const gap = /\r?\n\r?\n/.exec(raw);
  const head = gap ? raw.slice(0, gap.index) : raw;
  const body = gap ? raw.slice(gap.index + gap[0].length) : '';
  const headers: Record<string, string[]> = {};
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    (headers[name] ??= []).push(line.slice(colon + 1).trim());
  }
  return { headers, body };
}

// 0x80-0x9F of windows-1252, which some Node builds decode as ISO-8859-1 control characters.
const CP1252 = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];
const WESTERN = new Set(['windows-1252', 'cp1252', 'x-cp1252', 'iso-8859-1', 'iso8859-1', 'latin1', 'l1', 'us-ascii', 'ascii']);

function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  const label = (charset || 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '');
  if (WESTERN.has(label)) return Array.from(bytes, (b) => String.fromCharCode(b >= 0x80 && b < 0xa0 ? CP1252[b - 0x80]! : b)).join('');
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function binaryToBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function bytesToBinary(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
}

function pushChar(out: number[], ch: string, binary: boolean): void {
  const code = ch.charCodeAt(0);
  if (code < 0x80 || binary) out.push(code & 0xff);
  else for (const b of new TextEncoder().encode(ch)) out.push(b);
}

/** Decodes quoted-printable into bytes. `binary` means the input holds one byte per char. */
export function decodeQuotedPrintable(input: string, binary = false): Uint8Array {
  const out: number[] = [];
  const s = input.replace(/[ \t]+(?=\r?\n)/g, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch !== '=') {
      pushChar(out, ch, binary);
      continue;
    }
    if (s[i + 1] === '\r' && s[i + 2] === '\n') {
      i += 2;
    } else if (s[i + 1] === '\n') {
      i += 1;
    } else if (/^[0-9a-f]{2}$/i.test(s.slice(i + 1, i + 3))) {
      out.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(0x3d);
    }
  }
  return Uint8Array.from(out);
}

function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  try {
    return binaryToBytes(atob(clean.length % 4 === 1 ? clean.slice(0, -1) : clean));
  } catch {
    return new Uint8Array();
  }
}

/** Decodes RFC 2047 encoded words (`=?UTF-8?B?...?=`) in a header value. */
export function decodeHeader(value: string): string {
  return value
    .replace(/(=\?[^?\s]+\?[BbQq]\?[^?\s]*\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g, (_m, charset: string, enc: string, text: string) => {
      const bytes =
        enc.toUpperCase() === 'B' ? decodeBase64(text) : decodeQuotedPrintable(text.replace(/_/g, ' '), true);
      return decodeBytes(bytes, charset.split('*')[0]);
    });
}

/** Splits `type/subtype; a=b; c="d"` into its value and lower-cased parameters. */
export function parseHeaderParams(value: string): { value: string; params: Record<string, string> } {
  const [first = '', ...rest] = value.match(/(?:[^;"]+|"(?:[^"\\]|\\.)*")+/g) ?? [];
  const params: Record<string, string> = {};
  for (const part of rest) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    let val = part.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1).replace(/\\(.)/g, '$1');
    params[key] = val;
  }
  return { value: first.trim().toLowerCase(), params };
}

function decodeBody(entity: Entity, charset: string | undefined, binary: boolean): string {
  const cte = (entity.headers['content-transfer-encoding']?.[0] ?? '7bit').trim().toLowerCase();
  if (cte === 'base64') return decodeBytes(decodeBase64(entity.body), charset);
  if (cte === 'quoted-printable') return decodeBytes(decodeQuotedPrintable(entity.body, binary), charset);
  return binary ? decodeBytes(binaryToBytes(entity.body), charset) : entity.body;
}

function splitMultipart(body: string, boundary: string): string[] {
  const esc = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const delimiter = new RegExp(`(?:^|\\r?\\n)--${esc}(--)?[ \\t]*(?:\\r?\\n|$)`, 'g');
  const parts: string[] = [];
  let start = -1;
  for (let m = delimiter.exec(body); m; m = delimiter.exec(body)) {
    if (start >= 0) parts.push(body.slice(start, m.index));
    if (m[1]) return parts;
    start = m.index + m[0].length;
  }
  if (start >= 0) parts.push(body.slice(start));
  return parts;
}

function walk(entity: Entity, out: { text: string; html: string }, binary: boolean, depth: number): void {
  const type = parseHeaderParams(entity.headers['content-type']?.[0] ?? 'text/plain');
  const disposition = parseHeaderParams(entity.headers['content-disposition']?.[0] ?? '').value;
  if (type.value.startsWith('multipart/') && type.params['boundary'] && depth < 10) {
    for (const part of splitMultipart(entity.body, type.params['boundary'])) {
      walk(splitEntity(part), out, binary, depth + 1);
    }
    return;
  }
  if (disposition === 'attachment') return;
  if (type.value === 'text/plain' && !out.text) out.text = decodeBody(entity, type.params['charset'], binary);
  else if (type.value === 'text/html' && !out.html) out.html = decodeBody(entity, type.params['charset'], binary);
}

/** Pulls the addresses out of an address header such as `"Ana" <ana@x.test>, bo@x.test`. */
export function parseAddresses(value: string | undefined): string[] {
  return value ? (value.match(EMAIL) ?? []) : [];
}

/**
 * Parses a raw message: headers, the first text/plain and text/html parts, quoted-printable and
 * base64 bodies, and charsets. Pass bytes when you have them; a string is taken as already decoded text.
 */
export function parseMessage(raw: string | Uint8Array): ParsedMessage {
  const binary = typeof raw !== 'string';
  const source = binary ? bytesToBinary(raw) : raw;
  const entity = splitEntity(source);
  const headers: Record<string, string[]> = {};
  for (const [name, values] of Object.entries(entity.headers)) {
    headers[name] = values.map((v) => decodeHeader(binary ? decodeBytes(binaryToBytes(v), 'utf-8') : v));
  }
  const out = { text: '', html: '' };
  walk(entity, out, binary, 0);
  const date = headers['date']?.[0] ? new Date(headers['date'][0]) : undefined;
  return {
    headers,
    subject: headers['subject']?.[0] ?? '',
    from: parseAddresses(headers['from']?.[0])[0] ?? '',
    to: ['to', 'cc', 'bcc'].flatMap((h) => (headers[h] ?? []).flatMap(parseAddresses)),
    date: date && !isNaN(date.getTime()) ? date : undefined,
    text: out.text,
    html: out.html,
  };
}
