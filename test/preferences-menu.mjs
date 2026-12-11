// Phones keep Appearance and Language behind the ☰ menu (#78), which closes after each
// choice (#98). Open it first when it is the only way to reach those controls.
export async function revealPreferences(page) {
  const toggle = page.locator(".menu-toggle");
  if (!(await toggle.isVisible())) return;
  if (await page.locator("#site-menu").evaluate((menu) => menu.matches(":popover-open"))) return;
  await toggle.click();
  // Let the 160 ms opening transition settle: without JavaScript, Playwright cannot tell
  // when a moving element has stopped.
  await page.waitForTimeout(300);
}
