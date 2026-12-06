'use strict';

// Start the sign-in page, run the Cypress smoke spec against it and Mailpit, stop the page.
const path = require('node:path');
const cypress = require('cypress');
const { start } = require('../site/server');

const port = Number(process.env.SITE_PORT || 4321);

(async () => {
  const server = await start(port);
  let code = 1;
  try {
    const res = await cypress.run({
      project: path.join(__dirname, '..', '..'),
      configFile: path.join(__dirname, 'cypress.config.ts'),
      browser: 'electron',
      quiet: false,
    });
    if (res.status === 'failed') console.error(res.message);
    else code = res.totalFailed > 0 || res.totalTests === 0 ? 1 : 0;
  } finally {
    server.close();
  }
  process.exit(code);
})();
