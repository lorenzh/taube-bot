import { expect, test } from './support/signed-in';

// The e2e server has no launcher, so the memory of the host is unknown: the idle time is the
// setting these tests change, and the container fields stay locked.

test('E72, E73: the area "Server" shows the idle time, saves a new one and keeps it after a reload', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Server' }).click();
  await expect(page).toHaveURL(/area=server/);
  const idle = page.getByLabel('Ruhezeit');
  await expect(idle).toBeEnabled();

  await idle.fill('45');
  await idle.press('Enter');
  await idle.blur();

  await page.reload();
  await expect(page.getByLabel('Ruhezeit')).toHaveValue('45');
});

test('E76: an idle time outside 5 to 120 minutes is refused with a hint and not saved', async ({
  page,
}) => {
  await page.goto('/settings?area=server');
  const idle = page.getByLabel('Ruhezeit');
  await expect(idle).toBeEnabled();
  const before = await idle.inputValue();

  await idle.fill('500');
  await idle.blur();

  await expect(page.getByTestId('range-hint')).toContainText('von 5 bis 120');
  await page.reload();
  await expect(page.getByLabel('Ruhezeit')).toHaveValue(before);
});

test('E73: without a connection the server settings are read-only and show the last values', async ({
  page,
  context,
}) => {
  await page.goto('/settings?area=server');
  const idle = page.getByLabel('Ruhezeit');
  await expect(idle).toBeEnabled();
  const value = await idle.inputValue();

  await context.setOffline(true);

  await expect(page.getByTestId('server-offline')).toBeVisible();
  await expect(idle).toBeDisabled();
  await expect(idle).toHaveValue(value);

  await context.setOffline(false);
  await expect(idle).toBeEnabled();
});

test('E73, E74: a change on one device shows up on another without a reload', async ({
  page,
  browser,
}) => {
  await page.goto('/settings?area=server');
  await expect(page.getByLabel('Ruhezeit')).toBeEnabled();

  const other = await browser.newContext({ storageState: await page.context().storageState() });
  const otherPage = await other.newPage();
  await otherPage.goto('/settings?area=server');
  const otherIdle = otherPage.getByLabel('Ruhezeit');
  await expect(otherIdle).toBeEnabled();
  await otherIdle.fill('77');
  await otherIdle.blur();

  await expect(page.getByLabel('Ruhezeit')).toHaveValue('77');
  await other.close();
});

test('E75: the device settings are stored on this device only and stay after a reload', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: /^Datumsformat/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('radio', { name: /^JJJJ-MM-TT/ })
    .click();
  await expect(page.getByTestId('format-example')).toContainText(/\d{4}-\d{2}-\d{2}/);

  await page.getByRole('switch', { name: /Enter sendet/ }).uncheck();

  await page.reload();
  await expect(page.getByTestId('format-example')).toContainText(/\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole('switch', { name: /Enter sendet/ })).not.toBeChecked();
});
