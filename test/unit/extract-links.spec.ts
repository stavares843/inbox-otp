import { test, expect } from '@playwright/test';
import { extractLink, extractLinks, unwrapTrackingUrl, decodeEntities, htmlToText } from 'inbox-otp';
import { load } from '../helpers';

const MAGIC = 'https://example.app/auth/magic?token=q8Zr2LmX0pT7vKcY4wN9sJ&email=test-user%40inbox.test';
const RESET = 'https://app.example.net/reset-password?token=r7Kq92xLmP&uid=1842';

test.describe('links in the corpus', () => {
  test('quoted-printable soft breaks and &amp; are decoded in the href', () => {
    const m = load('multipart-qp-magic-link.eml');
    expect(extractLinks(m)).toEqual([
      MAGIC,
      'https://example.app/help',
      'https://example.app/settings/notifications',
    ]);
    expect(extractLink(m)).toBe(MAGIC);
  });

  test('only the href is followed, not link-looking text in the HTML', () => {
    const m = load('multipart-qp-magic-link.eml');
    const htmlOnly = { html: m.html };
    expect(extractLinks(htmlOnly)).toHaveLength(3);
  });

  test('match by substring, pattern or function', () => {
    const m = load('multipart-qp-magic-link.eml');
    expect(extractLink(m, { match: '/help' })).toBe('https://example.app/help');
    expect(extractLink(m, { match: /settings\/\w+$/ })).toBe('https://example.app/settings/notifications');
    expect(extractLink(m, { match: (u) => u.includes('token=') })).toBe(MAGIC);
    expect(extractLink(m, { match: 'nowhere' })).toBeNull();
  });

  test('tracking redirects stay wrapped by default', () => {
    const m = load('tracked-reset.eml');
    const link = extractLink(m)!;
    expect(link.startsWith('https://mandrill.example/track/click/30112/')).toBe(true);
  });

  test('unwrap: true resolves query, base64 and nested JSON targets', () => {
    const m = load('tracked-reset.eml');
    expect(extractLink(m, { unwrap: true })).toBe(RESET);
    expect(extractLinks(m, { unwrap: true })).toEqual([
      'https://app.example.net/',
      RESET,
      'https://app.example.net/unsubscribe?id=9',
      'https://twitter.com/example',
      'https://u123.ct.sendgrid.example/ls/click?upn=u001.Xyz-2BAbc-3D-3D',
      'https://u123.ct.sendgrid.example/ls/click?upn=u001.Unsub-2B99',
    ]);
    expect(extractLink(m, { unwrap: true, match: 'reset-password' })).toBe(RESET);
  });

  test('a custom unwrap function', () => {
    const m = load('tracked-reset.eml');
    const unwrap = (u: string) => (u.includes('sendgrid.example') && u.includes('Xyz') ? 'https://app.example.net/reset-password?from=text' : undefined);
    expect(extractLinks({ text: m.text }, { unwrap })[0]).toBe('https://app.example.net/reset-password?from=text');
  });

  test('entities in a single-quoted href are decoded once', () => {
    expect(extractLinks(load('thin-space-entities.eml'))).toEqual(['https://example.dev/verify?d=77&c=918270&amp=1']);
  });

  test('a newsletter has no action link, only the ones it skips', () => {
    const m = load('newsletter-no-code.eml');
    expect(extractLink(m)).toBe('https://example.com/newsletter/2026-review?utm_source=email&utm_medium=newsletter');
    expect(extractLink({ html: '<a href="https://x.test/unsubscribe">Unsubscribe</a>' })).toBeNull();
  });
});

test.describe('links in strings', () => {
  test('text URLs lose trailing punctuation and keep balanced parentheses', () => {
    expect(extractLinks('Go to https://x.test/a. Or (https://x.test/b). See https://x.test/wiki/A_(b).')).toEqual([
      'https://x.test/a',
      'https://x.test/b',
      'https://x.test/wiki/A_(b)',
    ]);
  });

  test('angle-bracketed URLs in plain text are not mistaken for HTML', () => {
    expect(extractLinks('Confirm: <https://x.test/confirm?id=1>')).toEqual(['https://x.test/confirm?id=1']);
  });

  test('mailto, tel and fragments are skipped', () => {
    const html = '<a href="mailto:a@b.test">Mail</a><a href="tel:+1555">Call</a><a href="#top">Top</a><a href="https://x.test/verify">Verify</a>';
    expect(extractLinks(html)).toEqual(['https://x.test/verify']);
  });

  test('prefers the action link over the logo', () => {
    const html = '<a href="https://x.test/"><img alt="logo"></a><p>Hi</p><a href="https://x.test/e/abc123">Confirm my email</a>';
    expect(extractLink(html)).toBe('https://x.test/e/abc123');
  });

  test('an action link is kept when only its query mentions a skipped word', () => {
    const verify = 'https://app.test/verify?token=abc&next=%2Fsettings%2Fprivacy';
    expect(extractLink(`<a href="${verify}">Verify your email</a>`)).toBe(verify);
    expect(extractLink('<a href="https://x.test/u?action=unsubscribe&id=1">Click here</a>')).toBeNull();
    expect(extractLink('<a href="https://x.test/email/preferences?token=abc">Manage</a>')).toBeNull();
  });
});

test.describe('unwrapTrackingUrl', () => {
  const cases: [string, string, string | undefined][] = [
    ['Google redirect', 'https://www.google.com/url?q=https://x.test/a%3Fb%3D1&sa=D', 'https://x.test/a?b=1'],
    [
      'Outlook Safe Links',
      'https://eur01.safelinks.protection.outlook.com/?url=https%3A%2F%2Fx.test%2Freset%3Ft%3D9&data=05%7C02&reserved=0',
      'https://x.test/reset?t=9',
    ],
    ['plain target on a click path', 'https://click.esp.test/track/click?u=https%3A%2F%2Fx.test%2F', 'https://x.test/'],
    [
      'base64url target in a path segment',
      'https://links.esp.test/c/aHR0cHM6Ly9hcHAuZXhhbXBsZS5uZXQvdmVyaWZ5LWVtYWlsP3Q9Wng4MVFh/1',
      'https://app.example.net/verify-email?t=Zx81Qa',
    ],
    [
      'base64 JSON with an href',
      'https://e.esp.test/e/c/eyJocmVmIjoiaHR0cHM6Ly9hcHAuZXhhbXBsZS5uZXQvaW52aXRlL2FjY2VwdD9jb2RlPWludl81NVRxIiwibGlua19pZCI6N30/abc',
      'https://app.example.net/invite/accept?code=inv_55Tq',
    ],
    ['hash-based tracker cannot be decoded', 'https://u1.ct.sendgrid.example/ls/click?upn=u001.abc-2Bdef', undefined],
    ['a magic link with a redirect parameter is not a tracker', 'https://app.test/auth/verify?token=abc&redirect=https://app.test/home', undefined],
    ['not a URL', 'nope', undefined],
  ];
  for (const [name, input, out] of cases) {
    test(name, () => {
      expect(unwrapTrackingUrl(input)).toBe(out);
    });
  }
});

test('decodeEntities and htmlToText', () => {
  expect(decodeEntities('a&amp;b &lt;c&gt; &#x41;&#66; &euro;&nbsp;&unknown;')).toBe('a&b <c> AB € &unknown;');
  expect(htmlToText('<style>p{}</style><p>One</p><p>Two <b>bold</b></p><table><tr><td>a</td><td>b</td></tr></table>')).toBe('One\nTwo bold\na b');
});
