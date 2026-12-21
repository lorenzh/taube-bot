import { expect, test } from './support/signed-in';

// Keep Angular SwPush in the path. Only the browser's subscription API is synthetic.
test('§11.6: subscribe, choose approvals, see the warning and unsubscribe', async ({ page }) => {
  await page.addInitScript(() => {
    let active = false;
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic-test',
      toJSON: () => ({ keys: { auth: 'a'.repeat(22), p256dh: 'B'.repeat(87) } }),
      unsubscribe: async () => {
        active = false;
        return true;
      },
    };
    const registration = {
      pushManager: {
        getSubscription: async () => (active ? subscription : null),
        subscribe: async () => {
          active = true;
          return subscription;
        },
      },
    };
    const worker = Object.assign(new EventTarget(), {
      controller: { postMessage: () => undefined },
      getRegistration: async () => registration,
      register: async () => registration,
    });
    Object.defineProperty(navigator, 'serviceWorker', { value: worker });
  });
  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: /Push auf diesem Gerät/ });
  await expect(toggle).toBeEnabled();
  const save = () =>
    page.waitForResponse(
      (r) => r.url().endsWith('/api/push') && r.request().method() === 'PUT' && r.ok(),
    );
  await Promise.all([save(), toggle.check()]);
  await Promise.all([save(), page.getByRole('switch', { name: 'Freigaben' }).uncheck()]);
  await page.getByRole('tab', { name: 'Server' }).click();
  await expect(page.getByTestId('push-warning')).toBeVisible();
  await page.getByRole('tab', { name: 'Dieses Gerät' }).click();
  const removed = page.waitForResponse(
    (r) => r.url().endsWith('/api/push') && r.request().method() === 'DELETE' && r.ok(),
  );
  await Promise.all([removed, toggle.uncheck()]);
  await expect(toggle).not.toBeChecked();
});
