// Run by TestBrowser, which starts the site and describes it in WHM_SITE.
const { test, expect } = require("@playwright/test");
const site = JSON.parse(process.env.WHM_SITE);

async function signIn(page, who) {
  await page.goto(site.url + who.login);
  await page.locator("[name=email]").fill(who.email);
  await page.locator("[name=password]").fill(site.password);
  await page.locator("main button").click();
  await expect(page).not.toHaveURL(site.url + who.login);
}

for (const area of ["staff", "client"]) {
  test(`every ${area} page loads cleanly and fits a phone`, async ({ page }) => {
    test.setTimeout(120_000);
    const problems = [];
    page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()}: ${m.text()}`));
    page.on("pageerror", (e) => problems.push(`${page.url()}: ${e}`));
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, site[area]);
    for (const path of site[area].pages) {
      await page.goto(site.url + path);
      const wide = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= width) return "";
        const e = [...document.querySelectorAll("main *")].find((e) => e.getBoundingClientRect().right > width && !e.closest(".scroll"));
        return e ? e.outerHTML.slice(0, 120) : "something outside of main";
      });
      if (wide) problems.push(`${path} is wider than the screen: ${wide}`);
    }
    expect(problems).toEqual([]);
  });
}

test("a predefined reply is inserted where the cursor is", async ({ page }) => {
  await signIn(page, site.staff);
  await page.goto(site.url + "/admin/tickets/1");
  const box = page.locator("#message");
  await box.fill("before after");
  await box.evaluate((e) => e.setSelectionRange(7, 7));
  await page.getByText("Predefined replies").click();
  await page.getByText("Hello", { exact: true }).click();
  await page.locator("[data-insert]").click();
  await expect(box).toHaveValue("before Hello,\n\nthank you for writing.after");
});

test("deleting asks first", async ({ page }) => {
  await signIn(page, site.staff);
  await page.goto(site.url + "/admin/content/replies");
  await page.locator("main td a").first().click();
  const at = page.url();
  page.once("dialog", (d) => d.dismiss());
  await page.locator("[data-confirm] button").click();
  expect(page.url()).toBe(at);
  page.once("dialog", (d) => d.accept());
  await page.locator("[data-confirm] button").click();
  await expect(page.locator(".flash")).toBeVisible();
});

test("choosing a language applies at once", async ({ page }) => {
  await page.goto(site.url + "/store");
  await page.locator("[name=lang]").selectOption("zh-CN");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
});
