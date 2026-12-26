import type { Page } from "@playwright/test"
import { deflateSync } from "node:zlib"
import { expect, test } from "./fixtures"

// Logs in through the real identity server, with GitHub replaced by
// e2e/fake-github/server.mjs. One user is shared, so the tests run in order.
test.describe.configure({ mode: "serial" })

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

/** Unique per call, since the API rejects payloads that already exist. */
function encodeBlueprint(label: string): string {
  const blueprint = {
    item: "blueprint",
    label,
    // Factorio 2.x: no type for items, and types that didn't exist in 1.x
    icons: [
      { index: 1, signal: { name: "transport-belt" } },
      { index: 2, signal: { name: "vulcanus", type: "space-location" } },
    ],
    entities: [
      { entity_number: 1, name: "transport-belt", position: { x: 0.5, y: 0.5 } },
    ],
    version: 562949958402048,
  }
  return `0${deflateSync(JSON.stringify({ blueprint })).toString("base64")}`
}

/** Goes from any page to the second step of the build form. */
async function enterBlueprint(page: Page, label: string) {
  await page.getByRole("link", { name: "Add a build" }).click()
  await expect(
    page.getByRole("heading", { name: "Create a build" })
  ).toBeVisible()
  const encoded = encodeBlueprint(label)
  // retried, since text entered before hydration is lost
  await expect(async () => {
    await page.getByRole("textbox").fill(encoded)
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled({
      timeout: 1000,
    })
  }).toPass()
  await page.getByRole("button", { name: "Continue" }).click()
}

test("logging in survives a reload, and logging out ends the session", async ({
  page,
}) => {
  await login(page)

  await page.reload()
  await expect(page.getByText(username)).toBeVisible()

  await page.goto("/api/auth/logout")
  await page.goto("/")
  await expect(page.getByRole("link", { name: "Login" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Add a build" })).toHaveCount(0)
})

test("a Factorio 2.x blueprint can be published", async ({ page }) => {
  const title = `E2E belt ${Date.now()}`

  await login(page)
  await enterBlueprint(page, title)

  await expect(page.getByLabel("Title")).toHaveValue(title)
  // enabled once the blueprint is rendered, which is the default cover
  await page.getByRole("button", { name: "Save build" }).click()

  await expect(page).toHaveURL(new RegExp(`/${username}/e2e-belt-`))
  await expect(page.getByRole("heading", { name: title })).toBeVisible()
  // styles of components that weren't on the first page: not the default blue
  await expect(page.getByRole("link", { name: "details" })).not.toHaveCSS(
    "color",
    "rgb(0, 0, 238)"
  )
  // the page has a second, hidden cover for narrow screens
  const cover = page
    .locator('img[src*="/images/covers/"]')
    .filter({ visible: true })
  // zero until the image has loaded, and when it's broken
  await expect(cover.first()).not.toHaveJSProperty("naturalWidth", 0)
})

test("the description editor loads nothing from other sites", async ({
  page,
}) => {
  await login(page)
  const foreign: string[] = []
  page.on("request", (request) => {
    const { hostname } = new URL(request.url())
    // empty for blob: URLs
    if (hostname && !/(^|\.)(localhost|local\.factorio\.tech)$/.test(hostname)) {
      foreign.push(request.url())
    }
  })
  await enterBlueprint(page, `E2E editor ${Date.now()}`)

  const bold = page.getByRole("button", { name: "Bold" })
  await expect(bold.locator("i")).toHaveCSS("mask-image", /^url\("data:image/)
  expect(foreign).toEqual([])
})
