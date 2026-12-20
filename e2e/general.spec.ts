import { expect, fillDetails, huf, mailsTo, mockPay, newEmail, shows, test } from './helpers';

test.describe('szabad ülés', () => {
  test('10 jegy a csoportos kedvezménnyel: a fizetés, a visszaigazolás', async ({ page }) => {
    const email = newEmail('szabad');
    await page.goto(`/fizetes/eloadas/${shows().general.code}`);
    await fillDetails(page, email);

    // 8 tickets: no discount yet; from 10 the coupon (4 000 × 10 = 40 000, −10% = 36 000)
    const count = page.getByRole('textbox', { name: 'Jegyek száma' });
    await count.fill('8');
    await expect(page.getByRole('button', { name: /^Fizetés/ })).toHaveText(huf(32000));
    await count.fill('10');
    await expect(page.locator('s')).toHaveText(huf(40000));
    const pay = page.getByRole('button', { name: /^Fizetés/ });
    await expect(pay).toHaveText(huf(36000));
    await pay.click();

    await mockPay(page);
    await expect(page.getByRole('main')).toContainText(/sikeres|Köszönjük/i);

    const mails = await mailsTo(email);
    const confirmation = mails.find((m) => /jegy/i.test(m.Subject));
    expect(confirmation, mails.map((m) => m.Subject).join(' | ')).toBeTruthy();
    expect(confirmation?.text).toMatch(huf(36000));
  });
});
