// The published entry points resolve through the exports map, from CommonJS and from ESM, by package name.
import { test, expect } from '@playwright/test';
import path = require('node:path');
import { execFileSync } from 'node:child_process';

test('CommonJS subpaths', () => {
  const root = require('inbox-otp');
  const pw = require('inbox-otp/playwright');
  const cy = require('inbox-otp/cypress');
  const plugin = require('inbox-otp/cypress/plugin');
  for (const name of ['createInbox', 'waitForMessage', 'waitForCode', 'waitForLink', 'extractCode', 'extractLinks', 'extractLink', 'unwrapTrackingUrl', 'htmlToText', 'decodeEntities', 'parseMessage', 'mailpit', 'mailhog', 'imap']) {
    expect(typeof root[name], name).toBe('function');
  }
  expect(root.__esModule).toBeUndefined();
  expect(typeof pw.test.extend).toBe('function');
  expect(typeof cy.registerInboxCommands).toBe('function');
  expect(typeof cy.extractCode).toBe('function');
  expect(typeof plugin.registerInboxTasks).toBe('function');
  expect(require('inbox-otp/package.json').name).toBe('inbox-otp');
});

test('ESM named and default imports', () => {
  const out = execFileSync(process.execPath, [path.join(__dirname, 'esm-consumer.mjs')], { encoding: 'utf8' });
  expect(out.trim()).toBe('function,123456,https://x.test/c,function,function,function,function,true,function,function,true,function,true,function');
});

test('the Cypress support entry loads outside Cypress and pulls in no adapter', () => {
  const file = require.resolve('inbox-otp/cypress');
  const before = new Set(Object.keys(require.cache));
  delete require.cache[file];
  require(file);
  const loaded = Object.keys(require.cache).filter((k) => !before.has(k) || k === file);
  expect(loaded.some((k) => /adapters|inbox\.js|wait\.js/.test(k))).toBe(false);
});

test('the package ships only dist, README and LICENSE', () => {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: path.join(__dirname, '..', '..'), encoding: 'utf8' });
  const files: string[] = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
  expect(files.filter((f) => !f.startsWith('dist/')).sort()).toEqual(['LICENSE', 'README.md', 'package.json']);
  expect(files).toContain('dist/cypress-plugin.d.mts');
});
