// The published entry points resolve through the exports map, from CommonJS and from ESM.
import path = require('node:path');
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

test('CommonJS entry points', () => {
  const root = require('playwright-fake-media');
  const pw = require('playwright-fake-media/playwright');
  for (const name of ['prepareMedia', 'chromiumArgs', 'firefoxPrefs', 'withFakeMedia', 'fakeMediaLaunchOptions', 'hasFfmpeg']) {
    expect(typeof root[name], name).toBe('function');
  }
  expect(typeof pw.test.extend).toBe('function');
  expect(typeof pw.expect).toBe('function');
  expect(pw.prepareMedia).toBe(root.prepareMedia);
});

test('ESM named imports', () => {
  const out = execFileSync(process.execPath, [path.join(__dirname, 'esm-check.mjs')], { encoding: 'utf8' });
  expect(out.trim()).toBe('function,function,function,function');
});
