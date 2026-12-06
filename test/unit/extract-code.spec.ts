import { test, expect } from '@playwright/test';
import { extractCode } from 'inbox-otp';
import { load } from '../helpers';

test.describe('extractCode on the corpus', () => {
  const cases: [string, string | null][] = [
    ['plain-otp.eml', '482913'],
    ['html-only.eml', '730114'],
    ['split-code-base64.eml', '640218'],
    ['receipt-with-pin.eml', '7391'],
    ['digit-boxes.eml', '509376'],
    ['code-in-subject.eml', '228104'],
    ['thin-space-entities.eml', '918270'],
    ['newsletter-no-code.eml', null],
    ['multipart-qp-magic-link.eml', null],
    ['tracked-reset.eml', null],
    ['alphanumeric-code.eml', null],
  ];
  for (const [file, code] of cases) {
    test(`${file} -> ${code}`, () => {
      expect(extractCode(load(file))).toBe(code);
    });
  }

  test('alphanumeric codes only when asked, dash removed', () => {
    expect(extractCode(load('alphanumeric-code.eml'), { alphanumeric: true })).toBe('K7Q29ZP');
  });

  test('length narrows the candidates', () => {
    expect(extractCode(load('plain-otp.eml'), { length: 6 })).toBe('482913');
    expect(extractCode(load('receipt-with-pin.eml'), { length: 4 })).toBe('7391');
    expect(extractCode(load('plain-otp.eml'), { length: 7 })).toBeNull();
  });

  test('pattern overrides the heuristics and returns the first group', () => {
    expect(extractCode(load('receipt-with-pin.eml'), { pattern: /Order number: (\d+)/ })).toBe('483920');
    expect(extractCode(load('plain-otp.eml'), { pattern: /\d{6}/g })).toBe('482913');
    expect(extractCode(load('plain-otp.eml'), { pattern: /nope (\d+)/ })).toBeNull();
  });
});

test.describe('extractCode on strings', () => {
  const cases: [string, string, string | null][] = [
    ['six digits after "code"', 'Your code is 123456.', '123456'],
    ['code before the word', '123456 is your verification code', '123456'],
    ['split by a space', 'Your code: 123 456', '123456'],
    ['split by a dash', 'Verification code 123-456', '123456'],
    ['split into pairs', 'OTP: 12 34 56', '123456'],
    ['non-breaking space', 'Code : 482 913', '482913'],
    ['alone on its line, no code word', 'Hello!\n\n  884421  \n\nSee you soon', '884421'],
    ['prefers the number near the code word', 'Ticket 555123 was updated. Your login code is 908172.', '908172'],
    ['skips a year next to the code word', 'In 2026 your sign-in code is 778899', '778899'],
    ['skips a copyright year a line below the code word', 'Your verification code is below.\n\n© 2026 Example', null],
    ['skips a copyright year alone on its line', 'Sign in to Example\n\nCopyright 2026', null],
    ['skips a price', 'Pay $1299 now. Code: 4410', '4410'],
    ['skips a price with a currency code', 'Total EUR 4999. Verification code 3141', '3141'],
    ['skips a percentage', 'Save 2500% today with code 6767', '6767'],
    ['skips a phone number', 'Call 555 0100 or use code 2468', '2468'],
    ['skips an international phone number', 'Questions: +44 20 7946 0958. PIN 1357', '1357'],
    ['skips digits inside a URL', 'Open https://x.test/verify/837261 or type code 112233', '112233'],
    ['skips a labelled number even with a code word after it', 'Order number: 483920\nPlease verify your email', null],
    ['skips a card ending in a number','Verify the card ending in 4821', null],
    ['skips a masked card number', 'New sign-in from card **** 4821', null],
    ['skips a masked card number without a space', 'A new sign-in to card ****4821', null],
    ['skips a card number masked with dots', 'Your login used card •••• 4821', null],
    ['skips a masked card next to the code', 'Card ending in 4821. Your verification code is 5566', '5566'],
    ['skips an order number','Order 483920 shipped. Your code is 9090', '9090'],
    ['skips dates and times', 'Code sent 06/12/2026 at 10:30', null],
    ['skips a ZIP code', 'Sent from Austin, TX 78701', null],
    ['no number at all', 'Welcome aboard!', null],
    ['zero-width spaces between digits', 'Code: 1​2​3​4​5​6', '123456'],
    ['HTML string', '<p>Your code</p><p><b>246810</b></p>', '246810'],
    ['decimal is not a code', 'Your code balance is 1234.56', null],
    ['too long for a code', 'Code 123456789', null],
    ['multilingual code word', 'Su código de verificación es 551177', '551177'],
  ];
  for (const [name, text, code] of cases) {
    test(name, () => {
      expect(extractCode(text)).toBe(code);
    });
  }

  test('a year is still a code when the code word is right before it', () => {
    expect(extractCode('Your code: 2024')).toBe('2024');
    expect(extractCode('Seu código é 2024')).toBe('2024');
    expect(extractCode('Your code:\n\n2024\n')).toBe('2024');
  });

  test('prefers the text part, falls back to HTML', () => {
    expect(extractCode({ text: 'Welcome!', html: '<p>Code: <b>373737</b></p>' })).toBe('373737');
    expect(extractCode({ text: 'Your code is below.\n\n© 2026 Example', html: '<p>Code: <b>373737</b></p>' })).toBe('373737');
    expect(extractCode({ text: 'Code 121212', html: '<p>Code: <b>373737</b></p>' })).toBe('121212');
  });
});
