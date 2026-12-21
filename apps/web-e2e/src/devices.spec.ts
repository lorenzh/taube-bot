import { expect, test } from './support/signed-in';
import { addOwnerDevice, signInWithPasskey } from './support/signed-in';

test('§11.4: lists this device with its browser and passkey', async ({ page }) => {
  await page.goto('/settings?area=server');

  const device = page.getByTestId('device').filter({ hasText: 'Dieses Gerät' });
  await expect(device).toContainText('Chrome auf');
  await expect(device).toContainText('Dieses Gerät');
  await expect(device).toContainText('Passkey Pixel 7');
});

test('§11.4: signs out another device, which then lands on the login', async ({
  page,
  browser,
}) => {
  // Earlier tests left sessions of the owner behind; the Firefox row is this test's device.
  const otherContext = await browser.newContext({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0',
  });
  const other = await otherContext.newPage();
  await addOwnerDevice(other);
  await signInWithPasskey(other);
  await page.goto('/settings?area=server');
  const otherDevice = page.getByTestId('device').filter({ hasText: 'Firefox auf Linux' });
  await expect(otherDevice).toHaveCount(1);

  await otherDevice.getByRole('button', { name: 'Abmelden' }).click();
  await expect(otherDevice).toHaveCount(0);

  await other.reload();
  await expect(other).toHaveURL(/\/login$/);
  await otherContext.close();
});

test('§11.4: "Alle abmelden" signs out this device too', async ({ page }) => {
  await page.goto('/settings?area=server');

  await page.getByRole('button', { name: 'Alle abmelden' }).click();

  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/settings?area=server');
  await expect(page).toHaveURL(/\/login$/);
});

test('§11.4: signing out this device leads to the login', async ({ page }) => {
  await page.goto('/settings?area=server');

  await page
    .getByTestId('device')
    .filter({ hasText: 'Dieses Gerät' })
    .getByRole('button', { name: 'Abmelden' })
    .click();

  await expect(page).toHaveURL(/\/login$/);
});
