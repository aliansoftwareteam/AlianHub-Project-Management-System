const { test, expect } = require('../support/test');

test('the sign-in form goes from the email to the password with Tab, and draws the forgotten password link on the label line', async ({ page }) => {
    await page.goto('/#/login');
    const email = page.locator('#email');
    const password = page.locator('#password');
    const link = page.getByRole('link', { name: 'Forgot password?' });
    await email.focus();
    await page.keyboard.press('Tab');
    await expect(password).toBeFocused();

    const [first, second, beside] = await Promise.all([email, password, link].map((field) => field.boundingBox()));
    expect(second.width).toBe(first.width);
    expect(beside.y + beside.height).toBeLessThanOrEqual(second.y);
    expect(Math.round(beside.x + beside.width)).toBe(Math.round(second.x + second.width));
});
