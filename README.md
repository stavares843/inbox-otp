# inbox-otp

[![npm](https://img.shields.io/npm/v/inbox-otp)](https://www.npmjs.com/package/inbox-otp)

Free, local email testing for Playwright and Cypress: wait for the sign-in,
password reset or verification email, then pull out the one-time code (OTP) or
magic link, with Mailpit, MailHog or any IMAP inbox.

![Terminal animation of inbox-otp running](https://raw.githubusercontent.com/stavares843/inbox-otp/main/docs/inbox-otp.gif)

```js
const inbox = createInbox();                    // test-lq3x9k-4f8a2c@inbox.test
await page.getByLabel('Email').fill(inbox.address);
await page.getByRole('button', { name: 'Email me a code' }).click();
const code = await inbox.waitForCode();         // '482913'
```

It reads mail from a local [Mailpit](https://mailpit.axllent.org) or MailHog,
or from any IMAP mailbox. The Playwright fixture and the Cypress commands are
thin layers over the same core.

## Why

Hosted email testing services (MailSlurp, Mailosaur and others) give you real
inboxes on the internet, which is what you need to test real deliverability. For
the common end-to-end case, "the app sent a code, type it in", they add an API
key, a network dependency, monthly quotas and a bill.

A local SMTP catcher does the same job for free. Point the app's SMTP settings
at Mailpit in the test environment, and every address on every domain lands in
one mailbox. What is left is the glue every project rewrites: give each test its
own address, poll the API until the message arrives, decode quoted-printable
and HTML, and find the code without picking up the year in the footer. That is
this package.

## Install

```sh
npm install --save-dev inbox-otp
```

Node 20 or later. `@playwright/test`, `cypress` and `imapflow` are optional peer
dependencies: install the ones you use. The core has no dependencies.

Run Mailpit next to your app, for example with Docker Compose:

```yaml
services:
  mailpit:
    image: axllent/mailpit:v1.34.1
    ports:
      - "1025:1025" # SMTP: point the app here
      - "8025:8025" # web UI and API: inbox-otp reads here
```

Then send the app's mail to `localhost:1025` (no TLS, no auth) and, if Mailpit
is not on `http://localhost:8025`, set `MAILPIT_URL`.

## Core API

```js
import { createInbox, extractCode, extractLink, mailpit } from 'inbox-otp';

const inbox = createInbox({ adapter: mailpit({ url: 'http://localhost:8025' }), domain: 'inbox.test' });
inbox.address; // a fresh address on the catch-all domain

const message = await inbox.waitForMessage({ subject: /reset/i, timeout: 15000 });
const code = extractCode(message);              // '482913' or null
const link = extractLink(message, { unwrap: true }); // the reset link, or null

await inbox.clear(); // delete this address's mail
```

- `createInbox(options?)` returns `{ address, adapter, waitForMessage, waitForCode, waitForLink, clear }`.
  Options: `adapter` (default `mailpit()`), `domain` (default `INBOX_OTP_DOMAIN`, then `inbox.test`),
  `prefix` (default `test`) and `address: (id) => string` to build the address yourself, such as
  `qa+${id}@example.com` for plus addressing on a real mailbox.
- `waitForMessage(adapter, { to?, subject?, since?, timeout?, poll?, filter? })` polls until a match
  arrives and returns the newest one. `subject` is a case-insensitive substring or a RegExp, `since`
  a `Date`, timestamp or ISO string, `timeout` defaults to 30000 ms and `poll` to 500 ms, `filter`
  is a last check on the full message. On timeout it throws with the subjects it did see for that
  address, so a wrong filter reads differently from no mail at all.
- `waitForCode(adapter, options)` and `waitForLink(adapter, options)` wait for a message that has a
  code or a link, skipping messages that do not (a welcome email that arrives first), and return it.
  The inbox methods are the same calls with `to` filled in.
- `extractCode(message, { length?, pattern?, alphanumeric? })`, `extractLinks(message, { match?, unwrap? })`
  and `extractLink(message, { match?, unwrap? })` take a message, or a body string.
- `parseMessage(raw)` parses a raw RFC 5322 message (string or bytes), for mail you fetched yourself.
  `unwrapTrackingUrl(url)`, `htmlToText(html)` and `decodeEntities(s)` are exported too.

## Playwright

```js
import { test, expect } from 'inbox-otp/playwright';

test.use({ inboxOptions: { domain: 'inbox.test' } });

test('sign in with the emailed code', async ({ page, inbox }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(inbox.address);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  const code = await inbox.waitForCode({ subject: 'sign-in code' });
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Welcome')).toBeVisible();
});

test('reset the password from the link', async ({ page, inbox }) => {
  // ...trigger the reset email
  await page.goto(await inbox.waitForLink({ match: '/reset-password', unwrap: true }));
});
```

Each test gets its own `inbox`, created on first use, and its mail is deleted
after the test (`inboxOptions: { clearAfter: false }` keeps it). Set
`inboxOptions` in the config's `use` or with `test.use`. To add the fixture to a
`test` you already extend:

```js
import { test as base } from '@playwright/test';
import { inboxFixtures } from 'inbox-otp/playwright';

export const test = base.extend(inboxFixtures);
```

## Cypress

The waiting runs in Node, through tasks registered in `setupNodeEvents`; the
commands call them with `cy.task`.

```js
// cypress.config.js
import { defineConfig } from 'cypress';
import { registerInboxTasks } from 'inbox-otp/cypress/plugin';
import { mailpit } from 'inbox-otp';

export default defineConfig({
  e2e: {
    setupNodeEvents(on) {
      registerInboxTasks(on, { adapter: mailpit({ url: 'http://localhost:8025' }), domain: 'inbox.test' });
    },
  },
});
```

```js
// cypress/support/e2e.js
import 'inbox-otp/cypress';
```

```js
it('signs in with the emailed code', () => {
  cy.createInbox().then((address) => {
    cy.visit('/login');
    cy.get('#email').type(address);
    cy.contains('button', 'Email me a code').click();
    cy.waitForCode({ to: address, subject: /sign-in/i }).then((code) => cy.get('#code').type(code));
    cy.contains('button', 'Verify').click();
  });
});
```

Commands: `cy.createInbox({ domain?, prefix? })` yields the address,
`cy.waitForMessage(options)` the message, `cy.waitForCode(options)` the code,
`cy.waitForLink(options)` the link, and `cy.clearInbox({ to? })` deletes mail
(all of it without `to`). Options are those of the core, with `to` required.
Everything crosses `cy.task` as JSON: strings and RegExps work, functions do
not, and a yielded message has its `date` as an ISO string. The `cy.task`
timeout is set from `timeout` plus 10 seconds. Types for the commands come with
`import 'inbox-otp/cypress'`. `extractCode`, `extractLink` and `extractLinks`
are exported from `inbox-otp/cypress` too, for use in the browser.

## How codes are found

`extractCode` reads the text part (with the subject in front), then the HTML
rendered to text if the text part has no code.

- A code is 4 to 8 digits, or exactly `length` if you pass one.
- Groups of the same size split by one space, non-breaking or thin space, or
  dash are joined: `123 456`, `123-456`, `12 34 56`, and `1 2 3 4 5 6` from a
  row of digit boxes. Zero-width characters and soft hyphens are dropped first.
- A number only counts when a code word is near it (code, OTP, PIN, passcode,
  one-time, verification, confirm, security, sign in, log in, 2FA, token,
  including compounds such as "Bestätigungscode") or when it stands alone on its
  line. The one closest to a code word wins, with a small bonus for standing
  alone on its line and for having six digits.
- Skipped: numbers inside URLs, words or identifiers (`#483920`, `A1234`,
  `/verify/837261`); prices (`$1,299.00`, `EUR 4999`, `49 €`) and
  percentages; dates and times (`05/12/2026`, `13:44`); phone numbers (`+44 20
  7946 0958`, `555 0100`, a number after "call" or "phone"); numbers labelled
  as something else (order, invoice, account, ticket, booking, zip or postal
  code, IBAN, card ending in...); the end of a masked card number (`**** 4821`,
  `•••• 4821`); and years 1900-2099 unless a code word sits
  right before them (`Your code is 2024`), so `© 2026` in a footer is never a
  code and the HTML part is read instead.
- `alphanumeric: true` also accepts upper-case codes that mix letters and
  digits, `K7Q-29ZP` returned as `K7Q29ZP`.
- `pattern` replaces all of this with your RegExp: the first match wins, its
  first capture group if it has one.

## How links are found

- Only `href` values of `<a>` elements in the HTML count, never link-looking
  text in it, followed by URLs in the text part. Duplicates are dropped and
  only `http(s)` links are kept.
- Quoted-printable (soft line breaks, `=3D`) is decoded when the message is
  parsed, and HTML entities (`&amp;`) in the `href` are decoded once.
- `extractLinks` returns every link in order. `extractLink` with `match`
  returns the first match; without, the link whose text or URL reads like an
  action (verify, confirm, reset, sign in, magic, token, invite...), skipping
  unsubscribe, preferences, legal, help and social links. Those words count in
  the link text, host and path; in the query string only unsubscribe and opt-out
  do, so `/verify?token=...&next=/settings/privacy` is still the action link.
- `unwrap: true` replaces click-tracking redirects by their target before
  matching: Google `/url?q=` and Outlook Safe Links, and any URL on a
  click/track/redirect-style path whose `url`, `u`, `q`, `target`, `redirect`,
  `p` (and similar) parameter or a path segment holds the target plainly or in
  base64, including base64 JSON. Trackers that store a hash on their side
  (SendGrid's `upn=`, Mailchimp, Mailgun) cannot be decoded offline and stay as
  they are: turn click tracking off in the test environment, or pass
  `unwrap: (url) => target | undefined` with your own rule. Unwrapping is off by
  default, so a magic link with its own `redirect=` parameter is never touched
  unless you ask.

## Adapters

All three implement the same interface (`list`, `get`, `clear`); pass any
object of that shape as `adapter` to read from somewhere else.

| Adapter | Reads | Notes |
| --- | --- | --- |
| `mailpit({ url?, auth?, headers? })` | `GET /api/v1/search?query=addressed:"..."`, `GET /api/v1/message/{ID}` | Default `url` is `MAILPIT_URL`, then `http://localhost:8025`. Needs Mailpit 1.18 or later. Finds the address in To, Cc or Bcc. Reading a message marks it read. Clears one address by ID through `DELETE /api/v1/messages`, leaving addresses that merely contain it. [API reference](https://mailpit.axllent.org/docs/api-v1/view.html) |
| `mailhog({ url?, auth?, headers? })` | `GET /api/v2/search?kind=to`, `GET /api/v1/messages/{id}` | Default `url` is `MAILHOG_URL`, then `http://localhost:8025`. Parses the raw MIME source. [API v2](https://github.com/mailhog/MailHog/blob/master/docs/APIv2.md) |
| `imap({ host, port?, secure?, auth, mailbox?, limit?, client? })` | IMAP `SEARCH TO`, `FETCH` | Needs `npm install --save-dev imapflow`. Port 993 with TLS by default, `INBOX` by default. One connection per call. |

`auth: { username, password }`, or credentials in the URL (`http://user:pass@host:8025`,
also in `MAILPIT_URL`), sends basic auth, for a Mailpit started with
`--ui-auth-file`.

## Limits

- It reads mail; it does not send it, and it does not test deliverability,
  spam scoring or rendering. Use a hosted service or a real mailbox for those.
- Matching is by recipient address. A catch-all mail server (Mailpit, MailHog,
  a catch-all domain on IMAP) is what makes `createInbox` addresses work. With
  IMAP the address must appear in the `To` header, since `SEARCH TO` reads the
  header, not the envelope.
- Polling, not push: a message is seen up to `poll` ms after it lands.
- `since` compares with the server's received time. With a remote IMAP server,
  clock skew between it and the test machine shifts that window; a fresh
  `createInbox` address needs no `since` at all.
- Each poll lists up to 50 messages per address on Mailpit and IMAP, and 250 on
  MailHog.
- Code and link detection is heuristic. It is tested against a corpus of
  realistic emails in `test/corpus`, but a template can still defeat it; pass
  `pattern` or `match` when you know the format.
- Only the first `text/plain` and `text/html` parts are read; attachments and
  forwarded messages are ignored.

## How it compares

Facts as of December 2026, from each project's own documentation.

| | inbox-otp | MailSlurp | Mailosaur | mailpit-api |
| --- | --- | --- | --- | --- |
| What it is | Library over a mail server you run | Hosted email and SMS API | Hosted email and SMS testing service | TypeScript client for the Mailpit REST API |
| Cost | Free (MIT) | Free plan with monthly limits, paid plans from $19.99/month | 14-day trial, paid plans from $20/month | Free (MIT) |
| Mail goes over the internet | No (local SMTP catcher) or your own IMAP | Yes | Yes | No |
| Needs an account and API key | No | Yes | Yes | No |
| Waits for a message | Yes | Yes | Yes | Yes |
| Code extraction | Yes, local heuristics | Regex, or an AI matching endpoint | Yes, automatic (`text.codes`, `html.codes`) | No |
| Link extraction | Yes, with click-tracker unwrapping | Yes | Yes | No |
| Playwright | Fixture | SDK | SDK | Client, fixture example in its docs |
| Cypress | Commands and tasks | `cypress-mailslurp` plugin | `cypress-mailosaur` plugin | Not documented |
| Servers | Mailpit, MailHog, IMAP | MailSlurp | Mailosaur | Mailpit |
| Real deliverability, SMS, spam checks | No | Yes | Yes | No |

## Development

```sh
npm install
npx playwright install chromium
npm run build          # compile src/ to dist/
npm test               # build, then the unit and adapter tests, type checks, and the end-to-end tests
npm run test:cypress   # build, then the Cypress smoke test (needs the Cypress binary and Mailpit)
npm run site           # the sign-in test page on http://127.0.0.1:4320
```

The source is TypeScript in `src/`, compiled by `tsc` to `dist/` with `.d.ts`
and `.d.mts` declarations; the tests run against `dist/` through the package's
own name.

- `test/unit` runs in Node: extraction and MIME parsing against the emails in
  `test/corpus`, the Mailpit and MailHog adapters against fake servers in
  `test/fakes` that return the shapes from those projects' API sources, the IMAP
  adapter against a fake imapflow client, the Playwright fixture, the Cypress
  tasks, the exports map from CommonJS and ESM, and `tsc` on consumer files
  under `module` `node16` and `nodenext` and on the Cypress smoke project.
- `test/e2e` drives the sign-in page in `test/site` in Chromium. The page sends
  real mail over SMTP to Mailpit, and the fixture reads it back. These tests
  need Mailpit on `MAILPIT_URL` (default `http://127.0.0.1:8025`) and SMTP on
  `SMTP_PORT` (default 1025); without it they are skipped with a message. CI
  runs them against the `axllent/mailpit` service container.
- `test/cypress` runs the same flows through the Cypress commands, in CI. Set
  `CYPRESS_INSTALL_BINARY=0` before `npm install` to skip the binary when you
  only need the types.

## Related tools

- [playwright-cross-tab](https://github.com/stavares843/playwright-cross-tab): act in one tab, check the other tabs update
- [playwright-fake-media](https://github.com/stavares843/playwright-fake-media): give the browser a fake camera and microphone fed from a video file
- [cookie-consent-check](https://github.com/stavares843/cookie-consent-check): prove nothing tracks before consent is given
- [stale-skips](https://github.com/stavares843/stale-skips): find skipped tests whose blocking issue is already resolved

## License

MIT
