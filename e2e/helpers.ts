import { readFileSync } from 'node:fs';
import path from 'node:path';

import { type Browser, test as base, expect, type Page } from '@playwright/test';

import { MAILPIT_URL } from './env';

/**
 * Every test (and every extra page of it) a visitor of its own: the rate limits count per address
 * (X-Forwarded-For, as the proxy sets it), and all tests come from this machine.
 */
const visitor = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join('.')}`;
export async function newVisitorPage(browser: Browser) {
  return browser.newPage({ extraHTTPHeaders: { 'x-forwarded-for': visitor() } });
}
export const test = base.extend({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright's fixture signature
  extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': visitor() }),
});
export { expect };

type Seeded = { id: number; code: string };
/** The seeded shows (e2e/seed.ts). */
export const shows = (): Record<'general' | 'pairA' | 'pairB' | 'seated' | 'free', Seeded> =>
  JSON.parse(readFileSync(path.join(process.cwd(), 'e2e/.data.json'), 'utf-8'));

/** An address of this test only (the e-mails are found by it; Mailpit is shared). */
export const newEmail = (name: string) =>
  `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@e2e.test`;

/** Forint amounts as the site writes them ("12 900 Ft", with a narrow or normal space). */
export const huf = (n: number) => new RegExp(`${n.toLocaleString('en').replace(/,/g, '\\s?')}\\s?Ft`);

/** The checkout's details and billing fields, logged out. */
export async function fillDetails(page: Page, email: string) {
  await page.getByLabel('Vezetéknév').fill('Teszt');
  await page.getByLabel('Keresztnév').fill('Elek');
  await page.getByLabel('E-mail-cím').fill(email);
  await page.getByLabel('Név a számlán').fill('Teszt Elek');
  await page.getByLabel('Irányítószám').fill('1000');
  await page.getByLabel('Város').fill('Budapest');
  await page.getByLabel('Cím (utca, házszám)').fill('Teszt u. 1.');
  await page.getByRole('checkbox', { name: /Általános Szerződési Feltételeket/ }).check();
}

/** On the mock provider's page: pay (or fail), then back on the result page. */
export async function mockPay(page: Page, outcome: 'Fizetés' | 'Sikertelen' | 'Mégse' = 'Fizetés') {
  await expect(page).toHaveURL(/\/fizetes\/mock\//);
  await page.getByRole('button', { name: outcome, exact: true }).click();
  await expect(page).not.toHaveURL(/\/fizetes\/mock\//);
}

export type Mail = { ID: string; Subject: string; To: { Address: string }[]; text: string; html: string };

/** The e-mails sent to this address, waiting until there are at least `count` (the job queue sends them). */
export async function mailsTo(address: string, count = 1, timeout = 30_000): Promise<Mail[]> {
  let found: { ID: string; Subject: string; To: { Address: string }[] }[] = [];
  await expect
    .poll(
      async () => {
        const r = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`);
        found = ((await r.json()) as { messages: typeof found }).messages ?? [];
        return found.length;
      },
      { timeout, message: `${count} e-mail(s) to ${address}` },
    )
    .toBeGreaterThanOrEqual(count);
  return Promise.all(
    found.map(async (m) => {
      const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${m.ID}`)).json()) as {
        Text: string;
        HTML: string;
      };
      return { ...m, text: full.Text, html: full.HTML };
    }),
  );
}
