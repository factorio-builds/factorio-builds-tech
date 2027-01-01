import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { fullBuild, loggedIn } from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server } from "../../../test/server"
import FavoriteButton from "../FavoriteButton"

const followers = api("/builds/alice/solar-field/followers")

describe("FavoriteButton", () => {
  it("adds and removes the favorite, and shows the new count", async () => {
    const tokens: Array<string | null> = []
    server.use(
      http.put(followers, ({ request }) => {
        tokens.push(request.headers.get("authorization"))
        return HttpResponse.json({ count: 4 })
      }),
      http.delete(followers, () => HttpResponse.json({ count: 3 }))
    )
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button", { name: "Favorite 3" }))
    await user.click(await screen.findByRole("button", { name: "Unfavorite 4" }))

    // fetching the list of followers would fail the test: it isn't declared
    expect(
      await screen.findByRole("button", { name: "Favorite 3" })
    ).toBeInTheDocument()
    expect(tokens).toEqual(["Bearer token-of-alice"])
  })

  it.each([
    ["the user already was a follower", 3],
    ["others followed since the page was loaded", 9],
  ])("shows the count of the server when %s", async (_, count) => {
    server.use(http.put(followers, () => HttpResponse.json({ count })))
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button"))

    expect(
      await screen.findByRole("button", { name: `Unfavorite ${count}` })
    ).toBeInTheDocument()
  })

  it("counts by itself when the API answers without a count", async () => {
    const empty = () => new HttpResponse(null, { status: 204 })
    server.use(http.put(followers, empty), http.delete(followers, empty))
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button", { name: "Favorite 3" }))
    await user.click(await screen.findByRole("button", { name: "Unfavorite 4" }))

    expect(
      await screen.findByRole("button", { name: "Favorite 3" })
    ).toBeInTheDocument()
  })

  it("sends one request for a double click", async () => {
    let requests = 0
    let answer!: () => void
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.put(followers, async () => {
        requests++
        await answered
        return HttpResponse.json({ count: 4 })
      })
    )
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.dblClick(screen.getByRole("button"))
    answer()

    expect(
      await screen.findByRole("button", { name: "Unfavorite 4" })
    ).toBeInTheDocument()
    expect(requests).toBe(1)
  })

  it("repeats the request when the answer is lost", async () => {
    server.use(
      http.put(followers, () => HttpResponse.error(), { once: true }),
      http.put(followers, () => HttpResponse.json({ count: 4 }))
    )
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button"))

    expect(
      await screen.findByRole(
        "button",
        { name: "Unfavorite 4" },
        { timeout: 3000 }
      )
    ).toBeInTheDocument()
  })

  it("keeps the old state when the request fails", async () => {
    server.use(
      http.put(followers, () => new HttpResponse(null, { status: 500 }))
    )
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button"))

    // the error has no text
    await waitFor(() => expect(screen.getByRole("button")).toHaveClass("is-error"))
    expect(screen.getByRole("button")).toHaveAccessibleName("Favorite 3")
  })

  it("does nothing when a visitor clicks", async () => {
    await renderWithProviders(<FavoriteButton build={fullBuild()} />)
    // the stylesheet already ignores the pointer, which is not under test here
    const user = userEvent.setup({ pointerEventsCheck: 0 })

    await user.click(screen.getByRole("button"))

    // a request would fail the test, since none is declared
    expect(screen.getByRole("button")).toHaveAccessibleName("Favorite 3")
  })
})
