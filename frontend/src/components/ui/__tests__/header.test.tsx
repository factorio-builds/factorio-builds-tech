import { screen, waitFor } from "@testing-library/react"
import { loggedIn } from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import Header from "../Header"

describe("Header", () => {
  it("offers a visitor to log in", async () => {
    await renderWithProviders(<Header />)

    expect(screen.getByText("Login")).toHaveAttribute("href", "/api/auth/login")
    expect(screen.queryByText("Add a build")).not.toBeInTheDocument()
  })

  it("offers a user to add a build, instead of logging in", async () => {
    await renderWithProviders(<Header />, { preloadedState: loggedIn })

    expect(screen.getByText("Add a build").closest("a")).toHaveAttribute(
      "href",
      "/build/create"
    )
    expect(screen.queryByText("Login")).not.toBeInTheDocument()
  })

  it("opens the user's own builds from the menu", async () => {
    const { user, currentUrl } = await renderWithProviders(<Header />, {
      preloadedState: loggedIn,
    })

    await user.click(await screen.findByRole("button", { name: /alice/ }))
    await user.click(screen.getByRole("menuitem", { name: "my builds" }))

    await waitFor(() => expect(currentUrl()).toBe("/alice/builds"))
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("opens the menu with the keyboard, and closes it with escape", async () => {
    const { user } = await renderWithProviders(<Header />, {
      preloadedState: loggedIn,
    })

    const button = await screen.findByRole("button", { name: /alice/ })
    button.focus()
    await user.keyboard("{Enter}")
    expect(screen.getAllByRole("menuitem")).toHaveLength(2)
    await user.keyboard("{Escape}")

    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })

  it("opens the sidebar on the home page only", async () => {
    const home = await renderWithProviders(<Header />, { url: "/" })
    // the burger has no accessible name
    await home.user.click(screen.getByRole("button", { name: "" }))
    expect(home.store.getState().layout.sidebar).toBe(true)
    home.unmount()

    await renderWithProviders(<Header />, { url: "/about" })
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})
