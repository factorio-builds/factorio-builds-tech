import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import { delay, http, HttpResponse } from "msw"
import { thinBuild } from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server } from "../../../test/server"
import { stubImage } from "../../../test/stubImage"
import { stubWidth } from "../../../test/stubWidth"
import BuildListPage from "../BuildListPage"

type TAnswer = () => Response | Promise<Response>

const answerWith = (title: string, totalCount = 7) =>
  HttpResponse.json({
    builds: [thinBuild({ title })],
    current_count: 1,
    total_count: totalCount,
  })

function serveBuilds(answers: Record<string, TAnswer>) {
  server.use(
    http.get(api("/builds"), ({ request }) =>
      answers[new URL(request.url).searchParams.get("q") ?? ""]()
    )
  )
}

async function openList() {
  const result = await renderWithProviders(<BuildListPage />)
  await waitFor(() => expect(page().getByText("All builds")).toBeVisible())
  return result
}

// The layout for small screens and the one for others are both in the page, and
// the stylesheet hides one.
const page = () => within(screen.getAllByRole("main")[0])
const list = () => page().getByText(/^Displaying/).closest("[aria-busy]")
const searchBox = () => screen.getAllByRole("textbox", { name: "Search" })[0]

beforeEach(() => {
  stubImage()
  stubWidth(320)
})

afterEach(() => onlineManager.setOnline(true))

describe("BuildListPage", () => {
  it("keeps the list while the next one loads", async () => {
    let answer!: (response: Response) => void
    serveBuilds({
      "": () => answerWith("All builds"),
      solar: () => new Promise((resolve) => (answer = resolve)),
    })
    const { user } = await openList()
    expect(list()).toHaveAttribute("aria-busy", "false")

    await user.type(searchBox(), "solar")
    await waitFor(() => expect(list()).toHaveAttribute("aria-busy", "true"))
    expect(page().getByText("All builds")).toBeInTheDocument()

    await waitFor(() => expect(answer).toBeDefined())
    answer(answerWith("Solar field", 1))
    expect(await page().findByText("Solar field")).toBeInTheDocument()
    expect(page().queryByText("All builds")).not.toBeInTheDocument()
    expect(list()).toHaveAttribute("aria-busy", "false")
  })

  it("shows the answer to the last search only", async () => {
    serveBuilds({
      "": () => answerWith("All builds"),
      slow: async () => {
        await delay(600)
        return answerWith("Slow answer")
      },
      fast: () => answerWith("Fast answer"),
    })
    const { user } = await openList()

    await user.type(searchBox(), "slow")
    await waitFor(() => expect(list()).toHaveAttribute("aria-busy", "true"))
    await user.clear(searchBox())
    await user.type(searchBox(), "fast")

    expect(await page().findByText("Fast answer")).toBeInTheDocument()
    await act(() => delay(700))
    expect(page().getByText("Fast answer")).toBeInTheDocument()
  })

  it("can try again when the builds can't be loaded", async () => {
    let isBroken = true
    serveBuilds({
      "": () => answerWith("All builds"),
      solar: () =>
        isBroken ? HttpResponse.error() : answerWith("Solar field"),
    })
    const { user } = await openList()

    await user.type(searchBox(), "solar")

    expect(await page().findByRole("alert")).toHaveTextContent(
      "The builds could not be loaded."
    )
    expect(page().queryByText(/^Displaying/)).not.toBeInTheDocument()

    isBroken = false
    await user.click(page().getByRole("button", { name: "Try again" }))
    expect(await page().findByText("Solar field")).toBeInTheDocument()
    expect(page().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says that it is offline, and loads the builds later", async () => {
    serveBuilds({
      "": () => answerWith("All builds"),
      solar: () => answerWith("Solar field"),
    })
    const { user } = await openList()
    act(() => onlineManager.setOnline(false))

    await user.type(searchBox(), "solar")
    expect(await page().findByRole("alert")).toHaveTextContent(
      "You are offline."
    )
    expect(page().getByText("All builds")).toBeInTheDocument()

    act(() => onlineManager.setOnline(true))
    expect(await page().findByText("Solar field")).toBeInTheDocument()
    expect(page().queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says when nothing matches", async () => {
    serveBuilds({
      "": () => answerWith("All builds"),
      nothing: () =>
        HttpResponse.json({ builds: [], current_count: 0, total_count: 0 }),
    })
    const { user } = await openList()

    await user.type(searchBox(), "nothing")

    expect(
      await page().findByText("Displaying 0 out of 0 builds")
    ).toBeInTheDocument()
  })
})
