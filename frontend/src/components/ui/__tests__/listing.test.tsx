import { screen, waitFor, within } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import { thinBuild } from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server } from "../../../test/server"
import { stubImage } from "../../../test/stubImage"
import { ESortDirection, ESortType } from "../../../types"
import BuildListPage from "../../pages/BuildListPage"
import BuildCardList from "../BuildCardList"
import BuildList from "../BuildList"
import BuildListSort from "../BuildListSort"
import FilterList from "../FilterList"
import Search from "../Search"

beforeEach(() => void stubImage())
afterEach(() => vi.unstubAllGlobals())

function stubWidth(width: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe() {
        this.callback(
          [{ contentRect: { width, height: 500 } } as ResizeObserverEntry],
          this as never
        )
      }
      unobserve() {}
      disconnect() {}
    }
  )
}

describe("Search", () => {
  it("applies the text once typing stops", async () => {
    const { user, store } = await renderWithProviders(<Search />)
    const dispatch = vi.spyOn(store, "dispatch")

    await user.type(screen.getByRole("textbox", { name: "Search" }), "solar")
    expect(store.getState().filters.query).toBe("")

    await waitFor(() => expect(store.getState().filters.query).toBe("solar"))
    expect(dispatch).toHaveBeenCalledOnce()
  })
})

describe("FilterList", () => {
  it("selects a tag and shows the number of selected tags", async () => {
    const { user, store } = await renderWithProviders(<FilterList />)
    const power = screen.getByRole("button", { name: "Power" })

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    await user.click(power)
    await user.click(screen.getByRole("checkbox", { name: "Solar" }))

    expect(screen.getByRole("checkbox", { name: "Solar" })).toBeChecked()
    expect(power).toHaveTextContent("Power1")
    expect(
      store.getState().filters.tags.filter((tag) => tag.isSelected)
    ).toEqual([{ group: "power", name: "solar", isSelected: true }])

    await user.click(power)
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
  })
})

describe("BuildListSort", () => {
  const sort = { type: ESortType.TITLE, direction: ESortDirection.ASC }

  it("changes the sort order", async () => {
    const { user, store } = await renderWithProviders(
      <BuildListSort sort={sort} />
    )

    await user.click(screen.getByText("title"))
    await user.click(screen.getByRole("button", { name: "favorites" }))

    expect(store.getState().filters.sort).toEqual({
      type: ESortType.FAVORITES,
      direction: ESortDirection.DESC,
    })
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })
})

describe("BuildCardList", () => {
  const items = ["a", "b", "c"].map((slug) =>
    thinBuild({ slug, title: `Build ${slug}` })
  )
  const sort = { type: ESortType.TITLE, direction: ESortDirection.ASC }

  it("shows a card for every build and the counts", async () => {
    stubWidth(700)

    const { container } = await renderWithProviders(
      <BuildCardList items={items} count={3} totalCount={9} sort={sort} />
    )

    expect(
      screen.getByText("Displaying 3 out of 9 builds")
    ).toBeInTheDocument()
    expect(container.querySelectorAll("[data-slug]")).toHaveLength(3)
    expect(screen.getByText("Build a").closest("a")).toHaveAttribute(
      "href",
      "/alice/a"
    )
  })

  // Bug: the closed sort dropdown still counts as an open overlay, so it swallows
  // clicks everywhere else on the page.
  it.fails("opens a build", async () => {
    stubWidth(320)
    const { user, currentUrl } = await renderWithProviders(
      <BuildCardList items={items} count={3} totalCount={3} sort={sort} />,
      { path: "/" }
    )

    await user.click(screen.getByText("Build b"))

    await waitFor(() => expect(currentUrl()).toBe("/alice/b"))
  })
})

describe("BuildList", () => {
  const options = { path: "/$user/builds", url: "/alice/builds" }
  const titles = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getByRole("link").textContent)

  it("sorts by the clicked column, and reverses on a second click", async () => {
    const { user } = await renderWithProviders(
      <BuildList
        items={[
          thinBuild({
            slug: "b",
            title: "Bravo",
            created_at: "2021-01-01T00:00:00Z",
            updated_at: "2021-05-01T00:00:00Z",
          }),
          thinBuild({
            slug: "a",
            title: "Alpha",
            created_at: "2021-02-01T00:00:00Z",
            updated_at: "2021-04-01T00:00:00Z",
          }),
        ]}
      />,
      options
    )
    expect(titles()).toEqual(["Alpha", "Bravo"])

    await user.click(screen.getByRole("button", { name: "Build title" }))
    expect(titles()).toEqual(["Bravo", "Alpha"])

    await user.click(screen.getByRole("button", { name: "Updated at" }))
    expect(titles()).toEqual(["Alpha", "Bravo"])

    await user.click(screen.getByRole("button", { name: "Created at" }))
    expect(titles()).toEqual(["Bravo", "Alpha"])
  })

  it("says so when the user has no builds", async () => {
    await renderWithProviders(<BuildList items={[]} />, options)

    expect(screen.getByText("No builds")).toBeInTheDocument()
    expect(screen.queryByRole("table")).not.toBeInTheDocument()
  })
})

describe("BuildListPage", () => {
  it("searches again when a filter changes", async () => {
    stubWidth(320)
    const queries: Array<string | null> = []
    server.use(
      http.get(api("/builds"), ({ request }) => {
        const q = new URL(request.url).searchParams.get("q")
        queries.push(q)
        return HttpResponse.json({
          builds: [thinBuild({ title: q ? `Result for ${q}` : "Everything" })],
          current_count: 1,
          total_count: 1,
          _links: {},
        })
      })
    )

    const { user } = await renderWithProviders(<BuildListPage />)
    // the layout is rendered once for small and once for large screens
    expect(await screen.findAllByText("Everything")).not.toHaveLength(0)

    await user.type(screen.getAllByLabelText("Search")[0], "solar")

    expect(await screen.findAllByText("Result for solar")).not.toHaveLength(0)
    expect(new Set(queries)).toEqual(new Set([null, "solar"]))
  })
})
