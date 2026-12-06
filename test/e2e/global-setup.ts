// Checks once whether Mailpit is up; workers inherit the result through the environment.
export default async function globalSetup(): Promise<void> {
  const url = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';
  const up = await fetch(`${url}/api/v1/info`)
    .then((r) => r.ok)
    .catch(() => false);
  process.env.INBOX_OTP_E2E = up ? '1' : '0';
  if (!up && process.env.CI) throw new Error(`Mailpit is not reachable at ${url}; CI must run the end-to-end tests`);
  if (!up) {
    console.log(
      `\nMailpit is not reachable at ${url}: skipping the end-to-end tests in test/e2e.\n` +
        'They run in CI against the axllent/mailpit service container. To run them here, start Mailpit\n' +
        '(SMTP on 1025, API on 8025) or set MAILPIT_URL and SMTP_PORT.\n',
    );
  }
}
