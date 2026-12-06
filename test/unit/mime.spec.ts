import { test, expect } from '@playwright/test';
import { parseMessage } from 'inbox-otp';
import { eml, load } from '../helpers';

test('headers: encoded words, addresses and date', () => {
  const m = load('split-code-base64.eml');
  expect(m.subject).toBe('Ihr Bestätigungscode');
  expect(m.headers['from']![0]).toBe('Büro Sicherheit <sicherheit@example.de>');
  expect(m.from).toBe('sicherheit@example.de');
  expect(m.to).toEqual(['test-user@inbox.test']);
  expect(m.date?.toISOString()).toBe('2026-12-05T11:00:00.000Z');
});

test('base64 body in UTF-8', () => {
  const m = load('split-code-base64.eml');
  expect(m.text).toContain('Ihr Bestätigungscode lautet:');
  expect(m.text).toContain('Hauptstraße 12');
  expect(m.html).toBe('');
});

test('quoted-printable: soft breaks, =3D and UTF-8 bytes', () => {
  const m = load('multipart-qp-magic-link.eml');
  expect(m.subject).toBe('Your magic link ✨');
  expect(m.text).toContain('token=q8Zr2LmX0pT7vKcY4wN9sJ&email=test-user%40inbox.test');
  expect(m.text).toContain('Didn’t ask for this?');
  expect(m.html).toContain('expires in 20 minutes.');
  expect(m.html).toContain('<a href="https://example.app/auth/magic?token=');
});

test('CRLF line endings, as mail arrives over SMTP, parse like the LF corpus', () => {
  for (const name of ['multipart-qp-magic-link.eml', 'tracked-reset.eml', 'thin-space-entities.eml']) {
    const lf = eml(name);
    const crlf = parseMessage(Buffer.from(lf.toString('latin1').replace(/\n/g, '\r\n'), 'latin1'));
    const { headers: _h, ...want } = parseMessage(lf);
    const { headers: _c, ...got } = crlf;
    expect({ ...got, text: got.text.replace(/\r\n/g, '\n'), html: got.html.replace(/\r\n/g, '\n') }).toEqual(want);
  }
});

test('nested multipart, windows-1252 and a skipped attachment', () => {
  const m = load('receipt-with-pin.eml');
  expect(m.text).toContain('Wireless headphones      €99.00');
  expect(m.html).toContain('<b>7391</b>');
  expect(m.text).not.toContain('JVBERi0');
});

test('HTML-only message', () => {
  const m = load('html-only.eml');
  expect(m.text).toBe('');
  expect(m.html).toContain('730&nbsp;114');
  expect(m.to).toEqual(['test-user@inbox.test']);
});

test('the same message parsed from bytes and from an already decoded string', () => {
  const bytes = eml('split-code-base64.eml');
  expect(parseMessage(bytes.toString('utf8'))).toEqual(parseMessage(bytes));
});

test('8bit UTF-8 body from bytes', () => {
  const raw = Buffer.from('Subject: Olá\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\nCódigo: 123456\r\n', 'utf8');
  const m = parseMessage(raw);
  expect(m.subject).toBe('Olá');
  expect(m.text).toBe('Código: 123456\r\n');
});

test('folded headers, Q-encoded words split in two, and no Date', () => {
  const raw = 'To: a@x.test,\r\n  "B, Person" <b@x.test>\r\nCc: c@x.test\r\nSubject: =?ISO-8859-1?Q?Caf=E9?=\r\n =?UTF-8?Q?_ol=C3=A1?=\r\n\r\nbody';
  const m = parseMessage(raw);
  expect(m.to).toEqual(['a@x.test', 'b@x.test', 'c@x.test']);
  expect(m.subject).toBe('Café olá');
  expect(m.date).toBeUndefined();
  expect(m.text).toBe('body');
});
