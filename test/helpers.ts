import { expect, type Page } from '@playwright/test';

export interface Sample {
  frames: number;
  width: number;
  height: number;
  centre: [number, number, number];
  rms: number;
  peakHz: number;
}

declare global {
  interface Window {
    started: Promise<unknown>;
    sample(): Sample;
  }
}

/** Opens the probe page, starts the camera and microphone, and waits for frames to flow. */
export async function capture(page: Page): Promise<Sample> {
  await page.goto('/');
  await page.click('#start');
  await page.evaluate(() => window.started);
  await expect.poll(() => page.evaluate(() => window.sample().frames), { timeout: 10_000 }).toBeGreaterThan(5);
  // Give the analyser a full window of audio.
  await page.waitForTimeout(300);
  return page.evaluate(() => window.sample());
}

export function expectColour(actual: number[], expected: number[], tolerance = 24): void {
  const off = actual.map((c, i) => Math.abs(c - expected[i]));
  expect(Math.max(...off), `got rgb(${actual}), wanted about rgb(${expected})`).toBeLessThanOrEqual(tolerance);
}

/** The analyser bins are 48000 / 4096 ≈ 11.7 Hz wide. */
export function expectTone(sample: Sample, hz: number): void {
  expect(sample.rms, 'microphone is silent').toBeGreaterThan(0.01);
  expect(Math.abs(sample.peakHz - hz), `peak at ${sample.peakHz} Hz, wanted ${hz} Hz`).toBeLessThan(25);
}
