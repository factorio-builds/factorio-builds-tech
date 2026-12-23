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
    let count = 3
    const tokens: Array<string | null> = []
    server.use(
      http.put(followers, ({ request }) => {
        tokens.push(request.headers.get("authorization"))
        count++
        return new HttpResponse(null, { status: 204 })
      }),
      http.delete(followers, () => {
        count--
        return new HttpResponse(null, { status: 204 })
      }),
      http.get(followers, () => HttpResponse.json({ count }))
    )
    const { user } = await renderWithProviders(
      <FavoriteButton build={fullBuild()} />,
      { preloadedState: loggedIn }
    )

    await user.click(screen.getByRole("button", { name: "Favorite 3" }))
    await user.click(await screen.findByRole("button", { name: "Unfavorite 4" }))

    expect(
      await screen.findByRole("button", { name: "Favorite 3" })
    ).toBeInTheDocument()
    expect(tokens).toEqual(["Bearer token-of-alice"])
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
