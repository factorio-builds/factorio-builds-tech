import { screen, waitFor } from "@testing-library/react"
import { renderWithProviders } from "../../test/renderWithProviders"
import Link from "../Link"

describe("Link", () => {
  it("navigates without a page load", async () => {
    const { user, currentUrl } = await renderWithProviders(
      <Link href="/alice/builds">builds</Link>
    )

    await user.click(screen.getByRole("link", { name: "builds" }))

    expect(currentUrl()).toBe("/alice/builds")
  })

  it("accepts an object, and leaves out undefined query values", async () => {
    await renderWithProviders(
      <Link
        href={{
          pathname: "/a/b",
          query: { tab: "details", page: 2, q: undefined },
          hash: "top",
        }}
        passHref
      >
        <a>tab</a>
      </Link>
    )

    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/a/b?tab=details&page=2#top"
    )
  })

  it.each(["https://example.com/x", "mailto:a@example.com", "//cdn.test/x"])(
    "renders %s as a plain link",
    async (href) => {
      await renderWithProviders(<Link href={href}>out</Link>)

      expect(screen.getByRole("link")).toHaveAttribute("href", href)
    }
  )

  it("leaves server routes to the browser", async () => {
    const { user } = await renderWithProviders(
      <Link href="/api/auth/login">login</Link>
    )
    let isHandledByRouter: boolean | undefined
    const onClick = (event: MouseEvent) => {
      isHandledByRouter = event.defaultPrevented
      event.preventDefault() // jsdom can't load pages
    }
    window.addEventListener("click", onClick, { once: true })

    await user.click(screen.getByRole("link"))

    expect(isHandledByRouter).toBe(false)
  })

  it("merges a nested anchor instead of nesting two", async () => {
    await renderWithProviders(
      <Link href="/">
        <a aria-label="Home">logo</a>
      </Link>
    )

    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/"
    )
  })

  describe("with passHref", () => {
    const options = { browserHistory: true }

    it("navigates, and calls the child's own click handler", async () => {
      const onClick = vi.fn()
      const { user, currentUrl } = await renderWithProviders(
        <Link href="/a/b?tab=c" passHref>
          <a onClick={onClick}>tab</a>
        </Link>,
        options
      )

      await user.click(screen.getByRole("link"))

      expect(onClick).toHaveBeenCalledOnce()
      await waitFor(() => expect(currentUrl()).toBe("/a/b?tab=c"))
    })

    it("leaves a click with a modifier key to the browser", async () => {
      const { user } = await renderWithProviders(
        <Link href="/a/b" passHref>
          <a>tab</a>
        </Link>,
        options
      )

      await user.keyboard("{Meta>}")
      await user.click(screen.getByRole("link"))
      await user.keyboard("{/Meta}")

      expect(window.location.pathname).toBe("/")
    })
  })
})
