import { test as base, expect } from "@playwright/test"

export const fixtures = {
  existingBuild: {
    owner: "brian-white",
    slug: "brians-bootstrap",
    title: "Brian's Bootstrap",
  },
  existingUserWithBuilds: {
    username: "brian-white",
  },
  missing: {
    owner: "nonexistent-user-zzz",
    slug: "nonexistent-build-zzz",
  },
}

export const test = base.extend<{ failOnPageError: void }>({
  // Uncaught errors, which include failed hydration in production builds.
  failOnPageError: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
