import type { Page } from "@playwright/test"
import { expect, fixtures, test } from "./fixtures"

// By role, which skips hidden elements: until the list has been measured, the
// page has copies of a card for other widths.
const card = (page: Page) =>
  page.getByRole("link", { name: fixtures.existingBuild.title })

test.describe("index (build list)", () => {
  test("renders the build list with results from the API", async ({ page }) => {
    await page.goto("/")

    await expect(page.getByRole("link", { name: /factorio builds/i })).toBeVisible()
    await expect(page.getByRole("link", { name: /login/i })).toBeVisible()

    await expect(card(page)).toBeVisible()
  })

  test("search input is present and accepts text", async ({ page }) => {
    await page.goto("/")
    const search = page.getByPlaceholder("Search")
    await expect(search).toBeVisible()
    await search.fill("reactor")
    await expect(search).toHaveValue("reactor")
  })

  test("a search term with special characters doesn't fail", async ({ page }) => {
    await page.goto("/")
    const response = page.waitForResponse(
      (res) => new URL(res.url()).searchParams.get("q") === "("
    )
    await page.getByPlaceholder("Search").fill("(")
    expect((await response).status()).toEqual(200)
  })

  // The API seeds a few builds with different tags, but none of them has this one.
  test("selecting a tag filters the list", async ({ page }) => {
    await page.goto("/")
    await expect(card(page)).toBeVisible()

    const response = page.waitForResponse((res) =>
      res.url().includes("tags=")
    )
    const counter = page.getByText("Counter", { exact: true })
    // retried, since a click before hydration does nothing
    await expect(async () => {
      await page.getByRole("button", { name: "Circuit", exact: true }).click()
      await expect(counter).toBeVisible({ timeout: 1000 })
    }).toPass()
    await counter.click()

    const url = new URL((await response).url())
    expect(url.searchParams.getAll("tags")).toEqual(["/circuit/counter"])
    await expect(card(page)).toHaveCount(0)
  })
})

test.describe("index without JavaScript", () => {
  test.use({ javaScriptEnabled: false })

  test("has build cards that open a build", async ({ page }) => {
    const { owner, slug } = fixtures.existingBuild
    await page.goto("/")
    await card(page).click()
    await expect(page).toHaveURL(`/${owner}/${slug}`)
  })
})
