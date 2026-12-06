// Type-checks an ESM and a CommonJS consumer of every entry point, Cypress types included, under
// module node16 and nodenext. Needs TypeScript and the cypress package's types (not its binary).
import { test, expect } from '@playwright/test';
import path = require('node:path');
import { execFileSync } from 'node:child_process';

function tsc(): string[] | null {
  try {
    return [process.execPath, require.resolve('typescript/bin/tsc')];
  } catch {
    return null;
  }
}

function check(project: string): string {
  const cmd = tsc();
  test.skip(!cmd, 'TypeScript is not installed');
  try {
    execFileSync(cmd![0]!, [cmd![1]!, '-p', path.join(__dirname, '..', project)], { encoding: 'utf8', stdio: 'pipe' });
    return '';
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    return String(err.stdout || '') + String(err.stderr || '');
  }
}

for (const mode of ['node16', 'nodenext']) {
  test(`types resolve for ESM and CommonJS consumers under module ${mode}`, () => {
    expect(check(`types/tsconfig.${mode}.json`)).toBe('');
  });
}

test('the Cypress smoke project type-checks with the command types', () => {
  expect(check('cypress/tsconfig.json')).toBe('');
});
