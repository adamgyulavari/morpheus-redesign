import type { Page } from '@playwright/test';

import { expect, fillDetails, huf, mailsTo, mockPay, newEmail, newVisitorPage, shows, test } from './helpers';

/** Seat by seat on the zoomed map: these seats (the count is theirs). */
async function pickSeats(page: Page, names: string[]) {
  await page.getByRole('radio', { name: 'Egyenként' }).click();
  await page.getByRole('button', { name: 'Nagyítás' }).click();
  for (const n of names) await page.getByRole('button', { name: new RegExp(`^${n}, Szabad`) }).click();
  for (const n of names) await expect(page.getByRole('button', { name: `${n}, A tiéd` })).toBeVisible();
}

test.describe('számozott helyek, árkategóriák', () => {
  test('„Legjobb ár”, két kategória, a fizetett összeg és a jegyek', async ({ page }) => {
    const email = newEmail('szamozott');
    await page.goto(`/fizetes/eloadas/${shows().seated.code}`);
    await expect(page.getByRole('textbox', { name: 'Jegyek száma' })).toHaveValue('2');

    // the cheapest: row 4 (C, 3 900)
    await page.getByRole('radio', { name: 'Legjobb ár' }).click();
    await expect(page.getByRole('main')).toContainText(/4\. sor/);
    await expect(page.getByRole('main')).toContainText(/2 × 3\s?900\s?Ft/);
    await expect(page.getByRole('main')).toContainText(new RegExp(`Fizetendő\\s*${huf(7800).source}`));

    // one in A (row 1), one in B (row 3)
    await pickSeats(page, ['Jobb oldal, 1. sor, 5. szék', 'Jobb oldal, 3. sor, 5. szék']);
    await expect(page.getByRole('main')).toContainText(/1 × 5\s?900\s?Ft/);
    await expect(page.getByRole('main')).toContainText(/1 × 4\s?900\s?Ft/);
    await expect(page.getByRole('main')).toContainText(new RegExp(`Fizetendő\\s*${huf(10800).source}`));

    await page.getByRole('button', { name: 'Tovább az adataidhoz' }).click();
    await fillDetails(page, email);
    const pay = page.getByRole('button', { name: /^Fizetés/ });
    await expect(pay).toHaveText(huf(10800));
    await pay.click();

    // the provider is asked for the same amount
    await expect(page.getByRole('main')).toContainText(huf(10800));
    await mockPay(page);

    const mails = await mailsTo(email);
    const tickets = mails.find((m) => m.Subject.startsWith('Jegyek'));
    expect(tickets, mails.map((m) => m.Subject).join(' | ')).toBeTruthy();
    expect(tickets?.text).toMatch(/1\. sor/);
    expect(tickets?.text).toMatch(/3\. sor/);
    expect(tickets?.text).toMatch(/1 × 5\s?900\s?Ft/);
    expect(tickets?.text).toMatch(/1 × 4\s?900\s?Ft/);
  });

  test('a helyeket közben más vette meg: vissza a térképre, az adatok megmaradnak', async ({ page, browser }) => {
    const seats = ['Bal oldal, 2. sor, 7. szék', 'Bal oldal, 2. sor, 8. szék'];
    const email = newEmail('elkeltek');
    await page.goto(`/fizetes/eloadas/${shows().seated.code}`);
    await pickSeats(page, seats);
    await page.getByRole('button', { name: 'Tovább az adataidhoz' }).click();
    await fillDetails(page, email);

    // meanwhile someone else buys the same two seats
    const other = await newVisitorPage(browser);
    await other.goto(`/fizetes/eloadas/${shows().seated.code}`);
    await pickSeats(other, seats);
    await other.getByRole('button', { name: 'Tovább az adataidhoz' }).click();
    await fillDetails(other, newEmail('masik'));
    await other.getByRole('button', { name: /^Fizetés/ }).click();
    await mockPay(other);
    await other.close();

    await page.getByRole('button', { name: /^Fizetés/ }).click();
    // back on the map, told why; the seats show as taken; the details are still there
    await expect(page.getByRole('button', { name: 'Tovább az adataidhoz' })).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Közben elkelt néhány kiválasztott hely');
    await page.getByRole('button', { name: 'Nagyítás' }).click();
    for (const n of seats) await expect(page.getByRole('button', { name: `${n}, Foglalt` })).toBeVisible();
    await page.getByRole('button', { name: 'Tovább az adataidhoz' }).click();
    await expect(page.getByLabel('E-mail-cím')).toHaveValue(email);
  });

  test('telefonon: „Legjobb ár”, tovább, fizetés @phone', async ({ page }) => {
    await page.goto(`/fizetes/eloadas/${shows().seated.code}`);
    await page.getByRole('radio', { name: 'Legjobb ár' }).click();
    await expect(page.getByRole('main')).toContainText(new RegExp(`Fizetendő\\s*${huf(7800).source}`));
    await page.getByRole('button', { name: 'Tovább az adataidhoz' }).click();
    await fillDetails(page, newEmail('telefon'));
    const pay = page.getByRole('button', { name: /^Fizetés/ });
    await expect(pay).toHaveText(huf(7800));
    await pay.click();
    await mockPay(page);
    await expect(page).toHaveURL(/\/fizetes\/eredmeny/);
  });
});
