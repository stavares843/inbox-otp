// End to end against a real Mailpit: the page mails over SMTP, the inbox reads through the API.
// CI runs Mailpit as a service container; locally start one (see the README) or the tests skip.
import { mailpit } from 'inbox-otp';
import { test, expect } from 'inbox-otp/playwright';

const MAILPIT_URL = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';

test.skip(
  process.env.INBOX_OTP_E2E !== '1',
  `Mailpit is not reachable at ${MAILPIT_URL}; these tests run in CI with the axllent/mailpit service container`,
);
test.use({ inboxOptions: { adapter: mailpit({ url: MAILPIT_URL }), domain: 'e2e.test' } });

test('sign in with the emailed code', async ({ page, inbox }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill(inbox.address);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await expect(page.getByRole('status')).toHaveText('Code sent');
  const code = await inbox.waitForCode({ subject: 'sign-in code', timeout: 15000 });
  expect(code).toMatch(/^\d{6}$/);
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('status')).toHaveText(`Signed in as ${inbox.address}`);
});

test('sign in with the emailed link, unwrapped from its click tracker', async ({ page, inbox }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill(inbox.address);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByRole('status')).toHaveText('Link sent');
  const link = await inbox.waitForLink({ unwrap: true, timeout: 15000 });
  expect(link).toContain('/magic?token=');
  await page.goto(link);
  await expect(page.getByRole('heading')).toHaveText(`Signed in as ${inbox.address}`);
});

test('the inbox only sees its own mail', async ({ page, inbox, request }) => {
  await request.post('/send-code', { data: { email: 'someone-else@e2e.test' } });
  await page.goto('/');
  await page.getByLabel('Email').fill(inbox.address);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  const message = await inbox.waitForMessage({ timeout: 15000 });
  expect(message.to).toEqual([inbox.address]);
  expect(message.text).toContain('Your sign-in code is');
  await mailpit({ url: MAILPIT_URL }).clear({ to: 'someone-else@e2e.test' });
});
