/** Anything with a subject, a text body or an HTML body; a `Message` qualifies. */
export interface MessageLike {
  subject?: string;
  text?: string;
  html?: string;
}

/** A message, or a body string (HTML when it contains tags, else plain text). */
export type Source = string | MessageLike;

export interface CodeOptions {
  /** Exact number of characters. Default: any code of 4 to 8 characters. */
  length?: number;
  /** Your own pattern; the first match wins, its first capture group if it has one. Turns the heuristics off. */
  pattern?: RegExp;
  /** Also accept upper-case codes that mix letters and digits, such as `K7Q2ZP` or `K7Q-2ZP`. */
  alphanumeric?: boolean;
}

export interface LinkOptions {
  /** Keep links containing this string, matching this pattern, or passing this function. Applied after unwrapping. */
  match?: string | RegExp | ((url: string) => boolean);
  /** Replace click-tracking redirects by their target: `true` for the built-in rules, or your own function. */
  unwrap?: boolean | ((url: string) => string | undefined);
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ',
  thinsp: ' ', hairsp: ' ', zwnj: '‌', zwj: '‍', shy: '­', ndash: '–',
  mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', bull: '•', middot: '·', copy: '©', reg: '®',
  trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', times: '×',
  deg: '°', colon: ':', sol: '/', quest: '?', equals: '=', num: '#', period: '.', comma: ',',
};

const INVISIBLE = /[­​-‍⁠﻿]/g;

/** A copy of a caller's pattern without `g` or `y`, so `test` and `exec` keep no `lastIndex` between calls. */
export function stateless(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags.replace(/[gy]/g, ''));
}

/** Decodes named (common ones) and numeric HTML entities. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  });
}

/** Renders HTML to plain text: block elements become line breaks, table cells spaces. */
export function htmlToText(html: string): string {
  const s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|tr|table|tbody|h[1-6]|li|ul|ol|blockquote|section|header|footer|center|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '');
  return decodeEntities(s)
    .replace(INVISIBLE, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

function isHtml(s: string): boolean {
  return /<(?:!doctype|!--|\/?(?:html|head|body|div|p|a|table|tbody|tr|td|th|br|span|img|h[1-6]|strong|b|i|em|ul|ol|li|center|font|meta|style)\b)/i.test(s);
}

/** The texts to search, best first: subject plus text part, then subject plus the HTML rendered. */
function texts(source: Source): string[] {
  if (typeof source === 'string') return [isHtml(source) ? htmlToText(source) : source.replace(INVISIBLE, '')];
  const subject = source.subject ? source.subject + '\n' : '';
  const out: string[] = [];
  if (source.text) out.push(subject + source.text.replace(INVISIBLE, ''));
  if (source.html) out.push(subject + htmlToText(source.html));
  if (!out.length) out.push(subject);
  return out;
}

// Code words, including compounds such as "Bestätigungscode" and "passcode".
const KEYWORD =
  /(?:code\b|c[oó]digo|codice|\botp\b|\bpin\b|one[- ]time|verif\p{L}*|confirm\p{L}*|security|sign[- ]?in|log[- ]?in|\b2fa\b|\bmfa\b|\btoken\b|passwor[dt])/giu;
// A label right before the number that makes it something other than a one-time code.
const NOT_A_CODE =
  /(?:\b(?:order|invoice|receipt|account|customer|reference|ref|ticket|case|tracking|booking|member(?:ship)?|transaction|suite|unit|apt|floor|room|flight|serial|model|company|registration|iban|card|ending(?:[ \t]+(?:in|with))?)|(?:post|zip|postal|area|country|bar|promo|discount|coupon|voucher)[ \t]*code)(?:[ \t]*(?:no\.?|nr\.?|number|num|id|#))?[ \t]*[:#]?[ \t]*$/iu;
const PHONE = /(?:phone|tel|telephone|call|fax|mobile|cell|whatsapp|sms|text us)\b[^\n\d]{0,12}$/iu;
// The visible end of a masked card or account number: "**** 4821", "•••• 4821", "xxxx 4821".
const MASKED = /(?:[*•●]{2,}|\bx{3,})[ \t-]*$/iu;
const CURRENCY_BEFORE = /(?:[$€£¥₹]|\b(?:usd|eur|gbp|brl|chf|jpy|cad|aud|r\$))\s?$/iu;
const UNIT_AFTER =
  /^\s?(?:[$€£¥₹%]|(?:usd|eur|gbp|brl|chf|dollars?|euros?|pounds?|px|kb|mb|gb|ms|km|mi|kg|lbs?|points?|pts|years?|items?|people|users)\b)/iu;
// What may sit between a code word and a year that is the code: punctuation and one short word ("Your code is 2024").
const YEAR_AFTER_KEYWORD = /^(?=[^©]{0,12}$)[^\p{L}\p{N}]*(?:\p{L}{1,3}[^\p{L}\p{N}]*)?$/u;
const BAD_PREV =/[\p{L}\p{N}_+#$€£¥₹@/\\.=&?%-]/u;
const BAD_NEXT = /[\p{L}\p{N}_%$€£¥₹@/\\=&]/u;

interface Candidate {
  code: string;
  score: number;
  index: number;
}

function lastMatchEnd(re: RegExp, s: string): number {
  let end = -1;
  re.lastIndex = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) end = m.index + m[0].length;
  return end;
}

function firstMatchStart(re: RegExp, s: string): number {
  re.lastIndex = 0;
  const m = re.exec(s);
  return m ? m.index : -1;
}

function score(text: string, start: number, end: number, code: string, opts: CodeOptions): number | null {
  const before = text.slice(Math.max(0, start - 80), start);
  const after = text.slice(end, end + 40);
  if (PHONE.test(before) || MASKED.test(before) || CURRENCY_BEFORE.test(before) || UNIT_AFTER.test(after)) return null;
  let s = 1;
  const kwEnd = lastMatchEnd(KEYWORD, before);
  const kwAfter = firstMatchStart(KEYWORD, after);
  if (NOT_A_CODE.test(before)) s -= 8;
  else if (kwEnd >= 0) s += 10 - (before.length - kwEnd) / 8;
  if (kwAfter >= 0) s += 6 - kwAfter / 8;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', end);
  const line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd).trim();
  const alone = line.length === end - start;
  if (alone) s += 4;
  if (/^(?:19|20)\d\d$/.test(code) && !(kwEnd >= 0 && YEAR_AFTER_KEYWORD.test(before.slice(kwEnd)))) return null;
  if (code.length === 6) s += 1;
  const nearWord = kwEnd >= 0 || kwAfter >= 0;
  if (!nearWord && !alone && opts.length === undefined) return null;
  return s > 0 ? s : null;
}

function lengthOk(code: string, opts: CodeOptions): boolean {
  return opts.length !== undefined ? code.length === opts.length : code.length >= 4 && code.length <= 8;
}

// Groups of the same size joined by one space or dash read as one code: "123 456", "12-34-56", "1 2 3 4 5 6".
function joinGroups(run: string): string | null {
  const seps = run.match(/[^\p{N}]/gu) ?? [];
  if (!seps.length) return run;
  if (seps.some((c) => '.,/:'.includes(c)) || new Set(seps).size > 1) return null;
  const groups = run.split(/[^\p{N}]/u);
  const size = groups[0]!.length;
  if (!groups.every((g) => g.length === size) || size > 4) return null;
  if (size === 1 && groups.length < 4) return null;
  return groups.join('');
}

function candidates(text: string, opts: CodeOptions): Candidate[] {
  const found: Candidate[] = [];
  const consider = (start: number, end: number, code: string) => {
    if (!lengthOk(code, opts)) return;
    const prev = text[start - 1] ?? ' ';
    const next = text[end] ?? ' ';
    if (BAD_PREV.test(prev) || BAD_NEXT.test(next)) return;
    if (next === '-' && /[\p{L}\p{N}]/u.test(text[end + 1] ?? '')) return;
    const s = score(text, start, end, code, opts);
    if (s !== null) found.push({ code, score: s, index: start });
  };
  const run = /\d+(?:[     .,/:-]\d+)*/g;
  for (let m = run.exec(text); m; m = run.exec(text)) {
    const joined = joinGroups(m[0].replace(/[    ]/g, ' '));
    if (joined) consider(m.index, m.index + m[0].length, joined);
  }
  if (opts.alphanumeric) {
    const alnum = /(?<![\p{L}\p{N}])(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{2,8}(?:-[A-Z0-9]{2,8})?(?![\p{L}\p{N}])/gu;
    for (let m = alnum.exec(text); m; m = alnum.exec(text)) {
      consider(m.index, m.index + m[0].length, m[0].replace(/-/g, ''));
    }
  }
  return found;
}

/**
 * Finds the one-time code in a message. Returns `null` when there is none.
 *
 * Joins codes split by spaces or dashes, prefers codes near words such as code, OTP or verification,
 * and skips years, prices, phone numbers, order numbers and anything inside a URL.
 */
export function extractCode(source: Source, options: CodeOptions = {}): string | null {
  for (const text of texts(source)) {
    if (options.pattern) {
      const m = stateless(options.pattern).exec(text);
      if (m) return m[1] ?? m[0];
      continue;
    }
    let best: Candidate | undefined;
    for (const c of candidates(text, options)) if (!best || c.score > best.score) best = c;
    if (best) return best.code;
  }
  return null;
}

interface FoundLink {
  url: string;
  text: string;
}

function trimUrl(url: string): string {
  let u = url.replace(/[.,;:!?'"]+$/, '');
  while (u.endsWith(')') && (u.match(/\(/g) ?? []).length < (u.match(/\)/g) ?? []).length) u = u.slice(0, -1);
  return u;
}

function collectLinks(source: Source): FoundLink[] {
  const html = typeof source === 'string' ? (isHtml(source) ? source : '') : (source.html ?? '');
  const text = (typeof source === 'string' ? (isHtml(source) ? '' : source) : (source.text ?? '')).replace(INVISIBLE, '');
  const out: FoundLink[] = [];
  const anchor = /<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)(?:<\/a\s*>|$)/gi;
  for (let m = anchor.exec(html); m; m = anchor.exec(html)) {
    const href = decodeEntities(m[1] ?? m[2] ?? m[3] ?? '').replace(/\s+/g, '');
    out.push({ url: href, text: htmlToText(m[4] ?? '') });
  }
  const bare = /\bhttps?:\/\/[^\s<>"'`\]]+/gi;
  for (let m = bare.exec(text); m; m = bare.exec(text)) {
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    out.push({ url: trimUrl(m[0]), text: text.slice(lineStart, m.index).trim() });
  }
  return out;
}

const TARGET_PARAMS = new Set(['url', 'u', 'q', 'target', 'redirect', 'redirect_url', 'dest', 'destination', 'link', 'to', 'r', 'href', 'goto', 'p']);
const TRACKER_PATH = /(?:^|\/)(?:click|clicks|track|tracking|redirect|redir|r|c|l|ls|link|links|out|wf|e|ss)(?:\/|$)/i;

function asUrl(s: string | undefined): string | undefined {
  const t = s?.trim();
  return t && /^https?:\/\/[^\s]+$/i.test(t) ? t : undefined;
}

function fromBase64(s: string): string | undefined {
  if (s.length < 12 || !/^[A-Za-z0-9+/_-]+=*$/.test(s)) return undefined;
  try {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '').padEnd(Math.ceil(s.length / 4) * 4, '='));
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
    return /^[\x20-\x7e\s -￿]*$/.test(text) ? text : undefined;
  } catch {
    return undefined;
  }
}

function urlInJson(s: string | undefined, depth = 0): string | undefined {
  if (!s || depth > 3 || !/^\s*[[{]/.test(s)) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(s);
  } catch {
    return undefined;
  }
  const stack: unknown[] = [value];
  while (stack.length) {
    const v = stack.shift();
    if (typeof v === 'string') {
      const found = asUrl(v) ?? urlInJson(v, depth + 1);
      if (found) return found;
    } else if (v && typeof v === 'object') {
      stack.push(...Object.values(v));
    }
  }
  return undefined;
}

function decodeTarget(value: string): string | undefined {
  const b64 = fromBase64(value);
  return asUrl(value) ?? asUrl(b64) ?? urlInJson(b64) ?? urlInJson(value);
}

/**
 * The target of a click-tracking redirect, or `undefined` when the URL is not one this recognises.
 * Recognises Google and Outlook Safe Links redirects, and links on a click/track/redirect path that carry
 * the target in a query parameter or a path segment, plain or base64 (JSON included).
 */
export function unwrapTrackingUrl(href: string): string | undefined {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return undefined;
  }
  const google = /(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname === '/url';
  const safelinks = /\.safelinks\.protection\.outlook\.com$/i.test(u.hostname);
  if (!google && !safelinks && !TRACKER_PATH.test(u.pathname)) return undefined;
  for (const [key, value] of u.searchParams) {
    if (!TARGET_PARAMS.has(key.toLowerCase())) continue;
    const target = decodeTarget(value);
    if (target) return target;
  }
  if (google || safelinks) return undefined;
  for (const segment of u.pathname.split('/')) {
    if (segment.length < 16) continue;
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // keep the raw segment
    }
    const target = decodeTarget(decoded);
    if (target) return target;
  }
  return undefined;
}

function unwrapAll(url: string, unwrap: LinkOptions['unwrap']): string {
  if (!unwrap) return url;
  const step = typeof unwrap === 'function' ? unwrap : unwrapTrackingUrl;
  let current = url;
  for (let i = 0; i < 5; i++) {
    const next = step(current);
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

function matches(url: string, match: LinkOptions['match']): boolean {
  if (match === undefined) return true;
  if (typeof match === 'string') return url.includes(match);
  if (typeof match === 'function') return match(url);
  return stateless(match).test(url);
}

function links(source: Source, options: LinkOptions): FoundLink[] {
  const seen = new Set<string>();
  const out: FoundLink[] = [];
  for (const link of collectLinks(source)) {
    if (!/^https?:\/\//i.test(link.url)) continue;
    const url = unwrapAll(link.url, options.unwrap);
    if (seen.has(url) || !matches(url, options.match)) continue;
    seen.add(url);
    out.push({ url, text: link.text });
  }
  return out;
}

/** Every http(s) link in the message, HTML hrefs first and then URLs in the text part, without duplicates. */
export function extractLinks(source: Source, options: LinkOptions = {}): string[] {
  return links(source, options).map((l) => l.url);
}

const ACTION = /verif|confirm|activat|reset|password|magic|sign[-_ ]?in|log[-_ ]?in|auth|token|invit|accept|validat|otp|\bcode\b|continue|get started/i;
const NOISE =
  /unsubscribe|opt[-_ ]?out|preferences|privacy|terms|\bhelp\b|support|facebook|twitter|\/\/(?:www\.)?x\.com|linkedin|instagram|youtube|tiktok|in (?:your |a |the )?browser|web ?version|view online/i;
const OPT_OUT = /unsubscribe|opt[-_ ]?out/i;

/**
 * The link the message is about. With `match`, the first link that matches. Without, the link whose
 * text or URL reads like an action (verify, confirm, reset, sign in, magic link...), skipping
 * unsubscribe, legal and social links. `null` when there is none.
 */
export function extractLink(source: Source, options: LinkOptions = {}): string | null {
  const found = links(source, options);
  if (options.match !== undefined) return found[0]?.url ?? null;
  let best: { url: string; score: number } | undefined;
  for (const { url, text } of found) {
    // The query of an action link can carry any page (?next=/settings/privacy); only opt-outs count there.
    if (NOISE.test(text) || NOISE.test(url.replace(/[?#].*$/s, '')) || OPT_OUT.test(url)) continue;
    const s = (ACTION.test(text) ? 2 : 0) + (ACTION.test(url) ? 2 : 0);
    if (!best || s > best.score) best = { url, score: s };
  }
  return best?.url ?? null;
}
