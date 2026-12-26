import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useLayoutEffect } from "react"
import { Provider as ReduxProvider } from "react-redux"
import { renderToString } from "react-dom/server"
import BuildCardList from ".."
import { makeStore } from "../../../../redux/store"
import { thinBuild } from "../../../../test/fixtures"
import { stubImage } from "../../../../test/stubImage"
import { stubWidth } from "../../../../test/stubWidth"
import { ESortDirection, ESortType } from "../../../../types"

beforeEach(() => void stubImage())
afterEach(() => void vi.useRealTimers())

const items = Array.from({ length: 30 }, (_, i) =>
  thinBuild({
    slug: `build-${i}`,
    title: `Build ${i}`,
    icons: [{ type: "item", name: "pipe" }],
  })
)

function app(builds = items) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })

  return (
    <RouterContextProvider router={router as never}>
      <ReduxProvider store={makeStore()}>
        <BuildCardList
          items={builds}
          count={builds.length}
          totalCount={builds.length}
          sort={{ type: ESortType.TITLE, direction: ESortDirection.ASC }}
        />
      </ReduxProvider>
    </RouterContextProvider>
  )
}

// puts the server's HTML in the page, like a browser before React starts
function serve(builds = items) {
  const container = document.createElement("div")
  document.body.append(container)
  container.innerHTML = renderToString(app(builds))

  return container
}

const cardsFor = (container: HTMLElement, colCount: number) =>
  Array.from(
    container.querySelectorAll<HTMLElement>(
      `[data-cols~="${colCount}"] > [data-cols~="${colCount}"] [data-slug]`
    )
  )

const columnsOf = (cards: HTMLElement[]) => {
  const columns = new Map<Element, (string | undefined)[]>()
  cards.forEach((card) => {
    const column = card.closest("a")!.parentElement!.parentElement!
    columns.set(column, [...(columns.get(column) ?? []), card.dataset.slug])
  })
  return Array.from(columns.values())
}

describe("<BuildCardList />", () => {
  // react-dom's server warns that layout effects don't run there
  beforeEach(() => {
    const { error } = console
    vi.spyOn(console, "error").mockImplementation((...args) => {
      if (!String(args[0]).includes("useLayoutEffect does nothing")) {
        error(...args)
        throw new Error(String(args[0]))
      }
    })
  })

  it.each([1, 2, 3, 4, 5, 6])(
    "keeps the server's cards in place with %i columns",
    async (colCount) => {
      const container = serve()
      const cards = cardsFor(container, colCount)
      const served = columnsOf(cards)

      expect(cards).toHaveLength(colCount * 3)
      expect(served).toHaveLength(colCount)
      expect(cards[0].closest("a")).toHaveAttribute("href", "/alice/build-0")
      expect(container.querySelector("img[src]")).toBeNull()

      stubWidth(colCount * 316)
      await act(async () => {
        render(app(), { container, hydrate: true })
      })

      const all = Array.from(
        container.querySelectorAll<HTMLElement>("[data-slug]")
      )
      expect(all).toHaveLength(30)
      expect(cards.every((card) => all.includes(card))).toBe(true)
      columnsOf(all).forEach((column, i) =>
        expect(column.slice(0, served[i].length)).toEqual(served[i])
      )
      expect(container.querySelector("[data-cols]")).toBeNull()
      // a cover and an icon each. A single column starts with two cards
      const shown = colCount === 1 ? 2 : 30
      expect(container.querySelectorAll("img[srcset]")).toHaveLength(shown)
      expect(container.querySelectorAll("img[src]")).toHaveLength(2 * shown)
    }
  )

  describe("in a single column", () => {
    const covers = () =>
      Array.from(document.querySelectorAll<HTMLImageElement>("img[srcset]"))

    // jsdom doesn't load images
    const settle = (img: HTMLImageElement, type: "load" | "error") => {
      Object.defineProperties(img, {
        complete: { value: true },
        currentSrc: { value: img.src },
        naturalWidth: { value: type === "load" ? 100 : 0 },
      })
      fireEvent(img, new Event(type))
    }

    async function visit() {
      const container = serve()
      stubWidth(316)
      await act(async () => {
        render(app(), { container, hydrate: true })
      })
    }

    it.each(["load", "error"] as const)(
      "loads the other covers after the %s of the first two",
      async (type) => {
        await visit()
        const [first, second] = covers()
        expect(covers()).toHaveLength(2)
        expect(first.closest("[data-slug]")).toHaveAttribute(
          "data-slug",
          "alice/build-0"
        )

        settle(first, "load")
        expect(covers()).toHaveLength(2)

        settle(second, type)
        // a failed cover is hidden until it's tried again
        expect(covers()).toHaveLength(type === "load" ? 30 : 29)
      }
    )

    it("loads them when the visitor scrolls", async () => {
      await visit()
      expect(covers()).toHaveLength(2)

      fireEvent.scroll(window)

      expect(covers()).toHaveLength(30)
    })

    it("loads them after a while when a first cover never answers", async () => {
      vi.useFakeTimers()
      await visit()
      settle(covers()[0], "load")

      act(() => void vi.advanceTimersByTime(7_900))
      expect(covers()).toHaveLength(2)

      act(() => void vi.advanceTimersByTime(100))
      expect(covers()).toHaveLength(30)
    })
  })

  it("shows cards in a list narrower than a card", async () => {
    stubWidth(240)
    render(app())

    expect(screen.getAllByRole("link")).toHaveLength(30)
  })

  it("starts with all cards when the visitor comes back", () => {
    stubWidth(3 * 316)
    render(app()).unmount()
    const seen: number[] = []
    const Probe = () => {
      useLayoutEffect(() => {
        seen.push(document.querySelectorAll("[data-slug]").length)
      }, [])
      return null
    }

    render(
      <>
        {app()}
        <Probe />
      </>
    )

    expect(seen).toEqual([30])
  })

  it("serves an empty list", () => {
    expect(serve([]).querySelector("[data-cols]")).toBeNull()
  })

  it("renders no cards where the list is hidden", async () => {
    const container = serve()
    stubWidth(0)
    await act(async () => {
      render(app(), { container, hydrate: true })
    })

    expect(container.querySelector("[data-slug]")).toBeNull()
  })
})
