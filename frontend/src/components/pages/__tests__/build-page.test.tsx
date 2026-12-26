import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { delay, http, HttpResponse } from "msw"
import { renderToString } from "react-dom/server"
import { useRouter } from "../../../lib/router"
import {
  blueprint,
  blueprintPayload,
  bookPayload,
  encode,
  fullBuild,
} from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server, servePayload } from "../../../test/server"
import { stubImage } from "../../../test/stubImage"
import { IFullBuild, IFullPayload } from "../../../types/models"
import { decodeBlueprint } from "../../../utils/blueprint"
import BuildPage from "../BuildPage"
import BlueprintJsonTab from "../BuildPage/tabs/blueprint-json-tab.component"

function Page({ build }: { build: IFullBuild }) {
  return <BuildPage build={build} router={useRouter()} />
}

beforeEach(() => void stubImage())

// Every tab has an element, and the stylesheet hides all but the active one.
const activeTab = () =>
  within(document.querySelector<HTMLElement>("div.is-active")!)

function holdPayload(payload: IFullPayload) {
  let answer!: () => void
  const held = new Promise<void>((resolve) => (answer = resolve))
  server.use(
    http.get(api(`/payloads/${payload.hash}`), async () => {
      await held
      return HttpResponse.json(payload)
    })
  )
  return answer
}

describe("BuildPage", () => {
  it("shows the build", async () => {
    const payload = blueprintPayload()
    servePayload(payload)

    await renderWithProviders(<Page build={fullBuild(payload)} />)

    expect(
      screen.getByRole("heading", { name: "Solar field" })
    ).toBeInTheDocument()
    expect(screen.getByText("ratio").tagName).toBe("STRONG")
    expect(screen.getByText("/power/solar")).toBeInTheDocument()
    expect(screen.getByText("Alice")).toHaveAttribute("href", "/alice/builds")
    expect(document.title).toBe("Factorio Builds | Solar field")
    await waitFor(() =>
      expect(screen.getByText("Raw").closest("a")).toHaveAttribute(
        "href",
        payload._links.raw.href
      )
    )
  })

  it("loads the pictures of the description after the blueprint", async () => {
    const payload = blueprintPayload()
    const answer = holdPayload(payload)
    const description = "Intro\n\n![Station](https://example.com/station.png)"

    await renderWithProviders(
      <Page build={{ ...fullBuild(payload), description }} />
    )
    const picture = screen.getByRole("img", { name: "Station" })
    expect(picture).not.toHaveAttribute("src")
    // keeps its place, or the pictures below it would load too
    expect(picture).toHaveStyle({ minHeight: "300px" })

    answer()
    await waitFor(() =>
      expect(picture).toHaveAttribute("src", "https://example.com/station.png")
    )
    expect(picture).toHaveAttribute("loading", "lazy")
    fireEvent.load(picture)
    expect(picture).not.toHaveStyle({ minHeight: "300px" })
  })

  it("loads the pictures of the description when the blueprint fails", async () => {
    const payload = blueprintPayload()
    server.use(
      http.get(api(`/payloads/${payload.hash}`), () => HttpResponse.error())
    )
    const description = "![Station](https://example.com/station.png)"

    await renderWithProviders(
      <Page build={{ ...fullBuild(payload), description }} />
    )

    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Station" })).toHaveAttribute("src")
    )
  })

  it("lists the required items, the most used first", async () => {
    const payload = blueprintPayload({
      entities: { accumulator: 21, "solar-panel": 25 },
      tiles: { "refined-concrete": 4 },
    })
    servePayload(payload)

    await renderWithProviders(<Page build={fullBuild(payload)} />, {
      url: "/alice/solar-field?tab=required-items",
    })

    expect(activeTab().getAllByText(/^× /).map((el) => el.textContent)).toEqual([
      "× 25",
      "× 21",
      "× 4",
    ])
    expect(activeTab().getByText("solar panel")).toBeInTheDocument()
  })

  it("marks the tab in the URL as active", async () => {
    const payload = blueprintPayload()
    servePayload(payload)

    await renderWithProviders(<Page build={fullBuild(payload)} />, {
      url: "/alice/solar-field?tab=blueprint-json",
    })

    expect(screen.getByText("blueprint json")).toHaveClass("is-active")
    expect(screen.getByText("details")).not.toHaveClass("is-active")
    expect(screen.getByText("required items")).toHaveAttribute(
      "href",
      "/alice/solar-field?tab=required-items"
    )
  })

  it("shows the blueprint string, and copies it", async () => {
    const payload = blueprintPayload()
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />,
      { url: "/alice/solar-field?tab=blueprint-string" }
    )

    expect(
      await activeTab().findByDisplayValue(payload.encoded)
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Copy to clipboard" }))

    expect(await navigator.clipboard.readText()).toBe(payload.encoded)
  })

  describe("before the payload has loaded", () => {
    const copy = () => screen.getByRole("button", { name: "Copy to clipboard" })

    it("shows and copies the string without waiting for it", async () => {
      const payload = blueprintPayload()
      let send = () => {}
      const sent = new Promise<void>((resolve) => (send = resolve))
      server.use(
        http.get(api(`/payloads/${payload.hash}`), () => delay("infinite")),
        http.get(api(`/payloads/${payload.hash}/raw`), async () => {
          await sent
          return HttpResponse.text(payload.encoded)
        })
      )
      const { user } = await renderWithProviders(
        <Page build={fullBuild(payload)} />,
        { url: "/alice/solar-field?tab=blueprint-string" }
      )

      await user.click(copy())

      expect(screen.getByText("Copying...")).toBeInTheDocument()
      send()
      await waitFor(() => expect(copy()).toBeEnabled())
      expect(await navigator.clipboard.readText()).toBe(payload.encoded)
      expect(
        activeTab().getByDisplayValue(payload.encoded)
      ).toBeInTheDocument()
    })

    it("can copy again after a failure", async () => {
      const payload = blueprintPayload()
      const fail = () => new HttpResponse(null, { status: 500 })
      server.use(
        http.get(api(`/payloads/${payload.hash}`), fail),
        http.get(api(`/payloads/${payload.hash}/raw`), fail)
      )
      const { user } = await renderWithProviders(
        <Page build={fullBuild(payload)} />
      )

      await user.click(copy())
      const again = await screen.findByRole("button", {
        name: "Copy failed, try again",
      })
      server.use(
        http.get(api(`/payloads/${payload.hash}/raw`), () =>
          HttpResponse.text(payload.encoded)
        )
      )
      await user.click(again)

      await waitFor(() => expect(copy()).toBeEnabled())
      expect(await navigator.clipboard.readText()).toBe(payload.encoded)
    })
  })

  it("keeps the tab links in place when the page updates", async () => {
    const payload = blueprintPayload()
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />,
      { url: "/alice/solar-field", browserHistory: true }
    )
    const link = screen.getByText("required items")

    await user.click(link)
    await waitFor(() =>
      expect(screen.getByText("required items")).toHaveClass("is-active")
    )

    // A link replaced between mouse down and mouse up loses the click.
    expect(link).toBeInTheDocument()
  })

  it("fills the string and JSON tabs once opened, and keeps them", async () => {
    const payload = blueprintPayload()
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />,
      { url: "/alice/solar-field", browserHistory: true }
    )
    expect(document.querySelectorAll("textarea")).toHaveLength(0)

    await user.click(screen.getByText("blueprint string"))
    await waitFor(() =>
      expect(activeTab().getByRole("textbox")).toHaveValue(payload.encoded)
    )
    const string = activeTab().getByRole("textbox")
    expect(document.querySelectorAll("textarea")).toHaveLength(1)

    await user.click(screen.getByText("blueprint json"))
    await waitFor(() =>
      expect(activeTab().getByRole("textbox").textContent).toBe(
        JSON.stringify(decodeBlueprint(payload.encoded), null, 1)
      )
    )
    const json = activeTab().getByRole("textbox")

    await user.click(screen.getByText("details"))
    await waitFor(() =>
      expect(activeTab().queryByRole("textbox")).not.toBeInTheDocument()
    )
    expect(string).toBeInTheDocument()
    expect(json).toBeInTheDocument()
  })

  it("decodes the JSON in the browser, not on the server", async () => {
    const payload = blueprintPayload()
    servePayload(payload)
    const tab = (
      <QueryClientProvider client={new QueryClient()}>
        <BlueprintJsonTab
          build={fullBuild(payload)}
          payload={{ loading: false, error: false, data: payload }}
          isActive
        />
      </QueryClientProvider>
    )
    const error = vi.spyOn(console, "error")
    const container = document.body.appendChild(document.createElement("div"))
    container.innerHTML = renderToString(tab)
    expect(container).toHaveTextContent(/^loading...$/)

    render(tab, { container, hydrate: true })

    expect(await screen.findByRole("textbox")).toHaveTextContent(/solar-panel/)
    expect(error).not.toHaveBeenCalled()
  })

  it("splits a long JSON into blocks, and copies all of it", async () => {
    const encoded = encode({
      blueprint: blueprint(Array.from({ length: 400 }, () => "solar-panel")),
    })
    const json = JSON.stringify(decodeBlueprint(encoded), null, 1)
    const payload = blueprintPayload({ encoded })
    servePayload(payload)
    const { user } = await renderWithProviders(
      <BlueprintJsonTab
        build={fullBuild(payload)}
        payload={{ loading: false, error: false, data: payload }}
        isActive
      />
    )
    const box = await screen.findByRole("textbox", { name: "Blueprint JSON" })
    const blocks = Array.from(box.children, (block) => block.textContent)
    expect(blocks.length).toBeGreaterThan(2)
    expect(blocks.join("\n")).toBe(json)

    await user.click(box)
    const copy = new Event("copy", { bubbles: true, cancelable: true })
    const setData = vi.fn()
    fireEvent(box, Object.assign(copy, { clipboardData: { setData } }))
    expect(setData).toHaveBeenCalledWith("text/plain", json)
  })

  it("only links to the edit page when the API allows it", async () => {
    const payload = blueprintPayload()
    servePayload(payload)
    const build = fullBuild(payload)

    const { unmount } = await renderWithProviders(<Page build={build} />)
    expect(screen.queryByText("edit build")).not.toBeInTheDocument()
    unmount()

    await renderWithProviders(
      <Page
        build={{
          ...build,
          _links: { ...build._links, edit: build._links.self },
        }}
      />
    )
    expect(screen.getByText("edit build").closest("a")).toHaveAttribute(
      "href",
      "/alice/solar-field/edit"
    )
  })

  it("shows the content of a book", async () => {
    const payload = bookPayload([
      blueprintPayload({
        hash: "1",
        label: "Panels",
        description: "First line\nSecond line",
        entities: { "solar-panel": 1 },
        tiles: { landfill: 2 },
      }),
      bookPayload([blueprintPayload({ hash: "2", label: "Nested" })], {
        hash: "3",
        label: "Inner book",
      }),
    ])
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />
    )

    expect(await screen.findByText("blueprints (2)")).toBeInTheDocument()
    expect(
      screen.getByText("Contains 1 entity & 2 tiles")
    ).toBeInTheDocument()
    expect(screen.getByText("Contains 1 blueprints")).toBeInTheDocument()

    const [first, second] = screen.getAllByRole("button", { name: "expand" })
    await user.click(first)
    expect(screen.getByText(/Second line/)).toBeInTheDocument()
    expect(screen.getByText("View in editor").closest("a")).toHaveAttribute(
      "href",
      `https://fbe.teoxoy.com/?source=${api("/payloads/1/raw")}`
    )

    expect(screen.queryByText("Nested")).not.toBeInTheDocument()
    await user.click(second)
    expect(screen.getByText("Nested")).toBeInTheDocument()
  })

  it("loads the string of a blueprint in a book once it is copied", async () => {
    const payload = bookPayload([blueprintPayload({ hash: "1" })])
    servePayload(payload)
    const requests: string[] = []
    server.use(
      http.get(api(`/payloads/${payload.hash}`), ({ request }) => {
        requests.push(request.url)
        return HttpResponse.json(payload)
      }),
      http.get(api("/payloads/1/raw"), ({ request }) => {
        requests.push(request.url)
        return HttpResponse.text("string of 1")
      })
    )
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />,
      { url: "/alice/solar-field?tab=blueprints" }
    )
    const expandButton = await screen.findByRole("button", { name: "expand" })
    expect(requests).toEqual([
      `${payload._links.self.href}?include_children=true&include_encoded=false`,
    ])

    await user.click(expandButton)
    const copyButton = activeTab().getByRole("button", {
      name: "Copy to clipboard",
    })
    await user.click(copyButton)
    await waitFor(() => expect(copyButton).toBeEnabled())

    expect(await navigator.clipboard.readText()).toBe("string of 1")
    expect(requests).toHaveLength(2)
  })

  it("loads the render of a blueprint once it is expanded", async () => {
    const { instances } = stubImage({ outcome: "pending" })
    const renders = () =>
      instances.filter((image) => image.src.includes("/images/renderings/"))
    const shownRender = () =>
      document.querySelector('img[src*="/images/renderings/"]')
    const payload = bookPayload([
      bookPayload(
        [blueprintPayload({ hash: "1" }), blueprintPayload({ hash: "2" })],
        { hash: "3", label: "Inner book" }
      ),
      blueprintPayload({ hash: "4" }),
    ])
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />
    )
    await screen.findByText("Inner book")
    const expandButtons = () =>
      screen.getAllByRole("button", { name: "expand" })

    await user.click(expandButtons()[0])
    expect(screen.getByText("Contains 2 blueprints")).toBeInTheDocument()
    expect(renders()).toHaveLength(0)

    const nestedBlueprint = expandButtons()[1]
    await user.click(nestedBlueprint)
    expect(renders().map((image) => image.src)).toEqual([
      api("/images/renderings/1?width=600&format=jpg&quality=75"),
    ])
    expect(shownRender()).toBeNull()

    act(() => renders()[0].settle("load"))
    expect(shownRender()).toHaveAttribute("src", renders()[0].src)

    await user.click(nestedBlueprint)
    expect(shownRender()).toBeNull()

    await user.click(nestedBlueprint)
    expect(shownRender()).toBeInTheDocument()
    expect(renders()).toHaveLength(1)
  })

  it("shows the small render of a zoomed blueprint until the large one is loaded", async () => {
    const { instances } = stubImage({ outcome: "pending" })
    const renders = () =>
      instances.filter((image) => image.src.includes("/images/renderings/"))
    const shownRender = () =>
      document.querySelector('img[src*="/images/renderings/"]')
    const payload = bookPayload([blueprintPayload({ hash: "1" })])
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />
    )
    await user.click(await screen.findByRole("button", { name: "expand" }))
    act(() => renders()[0].settle("load"))

    await user.click(shownRender()!)
    const [small, large] = renders().map((image) => image.src)
    expect(large).toBe(api("/images/renderings/1"))
    expect(shownRender()).toHaveClass("is-zoomed")
    expect(shownRender()).toHaveAttribute("src", small)

    act(() => renders()[1].settle("load"))
    expect(shownRender()).toHaveClass("is-zoomed")
    expect(shownRender()).toHaveAttribute("src", large)

    await user.click(shownRender()!)
    await user.click(shownRender()!)
    expect(shownRender()).toHaveAttribute("src", large)
    expect(renders()).toHaveLength(2)
  })

  it("stops waiting when the render of a blueprint fails", async () => {
    stubImage({ outcome: "error" })
    const payload = bookPayload([blueprintPayload({ hash: "1" })])
    servePayload(payload)
    const { user } = await renderWithProviders(
      <Page build={fullBuild(payload)} />
    )

    await user.click(await screen.findByRole("button", { name: "expand" }))

    expect(await screen.findByText("No image")).toBeInTheDocument()
  })

  it("says when the content of a book cannot be loaded", async () => {
    const payload = bookPayload([])
    server.use(
      http.get(
        api(`/payloads/${payload.hash}`),
        () => new HttpResponse(null, { status: 500 })
      )
    )

    await renderWithProviders(<Page build={fullBuild(payload)} />)

    expect(await screen.findByText("error?")).toBeInTheDocument()
    expect(screen.getByText("blueprints (...)")).toBeInTheDocument()
  })
})
