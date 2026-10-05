import { expect, test } from "@playwright/test";
import { TEST_ADMIN_KEY } from "../apps/api/test/support/admin-key.js";

// P5-16: the admin dashboard is a separate console at a secret address (ADMIN_KEY), not /admin
const ADMIN = `/${TEST_ADMIN_KEY}`;

// P5-06: the admin area. In local mode the owner is the admin: Settings links to it, it shows the services, the people
// and the feature flags, and a flag can be added and switched on. (Someone who isn't an admin: accounts.spec.js.)

test("the owner opens the admin console from Settings and switches a feature on", async ({ page }) => {
  await page.goto("/backup");
  await page.getByRole("link", { name: "Open the admin area" }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.getByText("one owner, nobody signs in")).toBeVisible();
  // its own menu, none of the app's pages
  await expect(page.getByRole("link", { name: "Today" })).toHaveCount(0);
  await page.getByRole("link", { name: /People/ }).click();
  await expect(page.getByRole("cell", { name: "admin", exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: /Feature flags/ }).click();

  const key = `e2e-flag-${Date.now()}`;
  await page.getByLabel("New flag").fill(key);
  await page.getByRole("button", { name: "Add and switch on" }).click();
  const box = page.getByRole("checkbox", { name: key });
  await expect(box).toBeChecked();
  await box.click();
  await expect(box).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: key })).not.toBeChecked();
});

test("/admin is not the admin console, and a wrong key is just a missing page", async ({ page }) => {
  for (const path of ["/admin", "/admin/whatever", "/not-the-admin-key-0123456789"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This page doesn't exist" })).toBeVisible();
  }
});

test("user activity and site settings", async ({ page }) => {
  await page.goto(`${ADMIN}/activity`);
  await expect(page.getByRole("heading", { name: "User activity" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Last active" })).toBeVisible();
  await page.goto(`${ADMIN}/settings`);
  await expect(page.getByRole("heading", { name: "Site settings" })).toBeVisible();
  await expect(page.getByText(".env: APP_MODE")).toBeVisible();
});

test("job sources: see how each one is doing, add a job board, switch it off", async ({ page }) => {
  await page.goto(`${ADMIN}/jobs`);
  await expect(page.getByRole("heading", { name: "Job sources" })).toBeVisible();
  await expect(page.getByRole("cell", { name: /Arbeitnow/ }).first()).toBeVisible();
  const board = `e2eboard${Date.now()}`;
  await page.getByLabel("Board name").fill(board);
  await page.getByRole("button", { name: "Add job board" }).click();
  const row = page.getByRole("row", { name: new RegExp(board) });
  await expect(row.getByText("not checked yet")).toBeVisible();
  await row.getByRole("button", { name: "Switch off" }).click();
  await expect(row.getByText("off")).toBeVisible();
  await expect(row.getByRole("button", { name: "Switch on" })).toBeVisible();
});

test("job list: find an occupation, add a local name, remove it", async ({ page }) => {
  await page.goto(`${ADMIN}/jobs`);
  await page.getByLabel("Find an occupation").fill("software dev");
  await page.getByRole("list", { name: "Occupations found" }).getByRole("button", { name: "Software Developers" }).click();
  const box = page.getByRole("region", { name: "Occupation Software Developers" });
  await expect(box.getByText("Software Engineer").first()).toBeVisible();
  const name = `Mohandes ${Date.now()}`;
  await box.getByLabel("Local name").fill(name);
  await box.getByLabel("Language").selectOption("ar");
  await box.getByRole("button", { name: "Add the name" }).click();
  await expect(box.getByText(`${name} (ar, local)`)).toBeVisible();
  await box.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(box.getByText(name)).toHaveCount(0);
});
