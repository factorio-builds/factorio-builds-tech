import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

// Logs in through the real identity server, with GitHub replaced by
// e2e/fake-github/server.mjs.

const username = "e2e-engineer"

async function login(page: Page) {
  await page.goto("/")
  await page.getByRole("link", { name: "Login" }).click()
  await page.getByRole("button", { name: /github/i }).click()

  const register = page.getByRole("button", { name: "Register" })
  const addBuild = page.getByRole("link", { name: "Add a build" })
  await expect(register.or(addBuild)).toBeVisible()
  if (await register.isVisible()) await register.click()

  await expect(addBuild).toBeVisible()
  await expect(page.getByText(username)).toBeVisible()
}

test("logging in survives a reload, and logging out ends the session", async ({
  page,
}) => {
  await login(page)

  await page.reload()
  await expect(page.getByText(username)).toBeVisible()

  await page.getByRole("button", { name: username }).click()
  await page.getByRole("menuitem", { name: "log off" }).click()
  await expect(page.getByRole("link", { name: "Login" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Add a build" })).toHaveCount(0)
})
