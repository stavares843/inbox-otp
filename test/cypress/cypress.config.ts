import { defineConfig } from 'cypress';
import { registerInboxTasks } from 'inbox-otp/cypress/plugin';
import { mailpit } from 'inbox-otp';

// Declared here so the type check needs no @types/node.
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  e2e: {
    baseUrl: `http://127.0.0.1:${process.env.SITE_PORT || 4321}`,
    specPattern: 'test/cypress/e2e/**/*.cy.ts',
    supportFile: 'test/cypress/support.ts',
    video: false,
    screenshotOnRunFailure: false,
    setupNodeEvents(on) {
      registerInboxTasks(on, { adapter: mailpit({ url: process.env.MAILPIT_URL || 'http://127.0.0.1:8025' }), domain: 'cypress.test' });
    },
  },
});
