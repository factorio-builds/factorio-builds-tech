import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { RouterProvider } from "@tanstack/react-router"
import { http, HttpResponse } from "msw"
import { getRouter } from "../../router"
import { blueprintPayload, fullBuild, thinBuild } from "../../test/fixtures"
import { api, server, servePayload } from "../../test/server"
import { stubImage } from "../../test/stubImage"
import { publicRuntimeConfig } from "../../utils/config"

vi.mock("../../components/form/MarkdownEditor", () => ({
  default: () => <textarea aria-label="Description" />,
}))

async function open(path: string) {
  window.history.replaceState(null, "", path)
  const router = getRouter()
  await router.load()
  await act(async () => {
    render(<RouterProvider router={router} />)
  })
  return router
}

const payload = blueprintPayload()
const build = fullBuild(payload)

function serveBuild() {
  server.use(
    http.get(api("/builds/alice/solar-field"), ({ request }) => {
      const { latest_version } = build
      const withString =
        new URL(request.url).searchParams.get("include_encoded") !== "false"
      return HttpResponse.json({
        ...build,
        latest_version: {
          ...latest_version,
          payload: {
            ...latest_version.payload,
            encoded: withString ? payload.encoded : undefined,
          },
        },
      })
    })
  )
  servePayload(payload)
}

beforeEach(() => {
  stubImage()
  server.use(
    http.get("*/api/auth/me", () => HttpResponse.json(null, { status: 401 }))
  )

  // The root route renders <html>, and React warns that it is inside a <div>.
  const log = console.error
  vi.spyOn(console, "error").mockImplementation((...args) => {
    if (!String(args[0]).includes("validateDOMNesting")) log(...args)
  })
})

describe("pages", () => {
  it("show the user of the session", async () => {
    server.use(
      http.get("*/api/auth/me", () =>
        HttpResponse.json({
          user: { sub: "1", username: "alice" },
          accessToken: "access",
        })
      )
    )

    await open("/about")

    expect(await screen.findByText("Add a build")).toBeInTheDocument()
    expect(screen.queryByText("Login")).not.toBeInTheDocument()
  })

  it("/ lists the builds", async () => {
    server.use(
      http.get(api("/builds"), () =>
        HttpResponse.json({
          builds: [thinBuild()],
          current_count: 1,
          total_count: 7,
        })
      )
    )

    await open("/")

    expect(
      screen.getAllByText("Displaying 1 out of 7 builds")
    ).not.toHaveLength(0)
    expect(document.querySelector("link[rel=preconnect]")).toBeNull()
  })

  it("/$user/$slug shows a build", async () => {
    serveBuild()

    await open("/alice/solar-field")

    expect(
      screen.getByRole("heading", { name: "Solar field" })
    ).toBeInTheDocument()
  })

  it("/$user/$slug connects to the API before the scripts run", async () => {
    serveBuild()

    await open("/alice/solar-field")

    const link = document.querySelector("head link[rel=preconnect]")
    expect(link).toHaveAttribute("href", publicRuntimeConfig.apiUrl)
    // without it, the connection isn't used for the payload
    expect(link).toHaveAttribute("crossorigin", "anonymous")
  })

  it("/$user/$slug keeps the favorite when the user comes back", async () => {
    let followers = 3
    let reload = Promise.resolve()
    server.use(
      http.get("*/api/auth/me", () =>
        HttpResponse.json({
          user: { sub: "1", username: "alice" },
          accessToken: "access",
        })
      ),
      http.get(api("/builds/alice/solar-field"), async () => {
        await reload
        const { href } = build._links.followers
        const _links = { ...build._links, followers: { href, count: followers } }
        return HttpResponse.json({ ...build, _links })
      }),
      http.put(build._links.followers.href, () =>
        HttpResponse.json({ count: ++followers })
      )
    )
    servePayload(payload)
    const router = await open("/alice/solar-field")
    await screen.findByText("Add a build")
    await userEvent.click(screen.getByRole("button", { name: "Favorite 3" }))
    await screen.findByRole("button", { name: "Unfavorite 4" })

    void router.navigate({ to: "/about" })
    await screen.findByRole("heading", { name: "About" })
    followers = 9
    let finishReload!: () => void
    reload = new Promise((resolve) => (finishReload = resolve))
    router.history.back()

    // the page is shown before the build is loaded again
    expect(
      await screen.findByRole("button", { name: "Unfavorite 4" })
    ).toBeInTheDocument()
    finishReload()
    expect(
      await screen.findByRole("button", { name: "Unfavorite 9" })
    ).toBeInTheDocument()
  })

  it("/$user/$slug/edit shows the form", async () => {
    serveBuild()

    await open("/alice/solar-field/edit")

    expect(await screen.findByLabelText(/^Title/)).toHaveValue("Solar field")
  })

  it.each([
    "/alice/solar-field",
    "/alice/solar-field/edit",
  ])("%s doesn't put the blueprint in the HTML", async (path) => {
    serveBuild()

    const router = await open(path)

    const { loaderData } = router.state.matches[router.state.matches.length - 1]
    expect(loaderData).toHaveProperty("build.title", "Solar field")
    expect(JSON.stringify(loaderData)).not.toContain(payload.encoded)
  })

  it.each(["/alice/gone", "/alice/gone/edit"])(
    "%s shows an error when the build does not exist",
    async (path) => {
      server.use(
        http.get(api("/builds/alice/gone"), () =>
          HttpResponse.json({}, { status: 404 })
        )
      )

      await open(path)

      expect(screen.getByText("Error:").parentElement).toHaveTextContent("404")
    }
  )

  it("/$user/builds lists the builds of a user", async () => {
    server.use(
      http.get(api("/users/alice/builds"), () =>
        HttpResponse.json({ builds: [thinBuild()] })
      )
    )

    await open("/alice/builds")

    expect(screen.getByRole("link", { name: "Solar field" })).toHaveAttribute(
      "href",
      "/alice/solar-field"
    )
  })

  it("/$user/builds loads the other pages when asked, also after an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const slugs: Record<string, string[]> = {
      1: ["c", "b"],
      // "b" again, as if a build was added after the first request
      2: ["b", "d"],
      3: ["a"],
    }
    let isDown = true
    server.use(
      http.get(api("/users/alice/builds"), ({ request }) => {
        const page = new URL(request.url).searchParams.get("page") as string
        if (page === "3" && isDown) {
          return HttpResponse.json({}, { status: 500 })
        }
        return HttpResponse.json({
          builds: slugs[page].map((slug) => thinBuild({ slug, title: slug })),
          total_count: 4,
          _links: page === "3" ? {} : { next: { href: "next" } },
        })
      })
    )
    const user = userEvent.setup()
    const titles = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getByRole("link").textContent)
    const count = () => screen.getByText(/^\d+$/).parentElement?.textContent

    await open("/alice/builds")
    expect(titles()).toEqual(["b", "c"])
    expect(count()).toBe("4 builds (2 shown)")

    await user.click(screen.getByRole("button", { name: "Show all builds" }))
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(titles()).toEqual(["b", "c", "d"])
    expect(count()).toBe("4 builds (3 shown)")

    isDown = false
    await user.click(screen.getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(count()).toBe("4 builds"))
    expect(titles()).toEqual(["a", "b", "c", "d"])
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /all builds|again/ })
    ).not.toBeInTheDocument()
  })

  it("/$user/builds shows no builds when the request fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    server.use(
      http.get(api("/users/alice/builds"), () =>
        HttpResponse.json({}, { status: 500 })
      )
    )

    await open("/alice/builds")

    expect(screen.getByText("No builds")).toBeInTheDocument()
  })

  it.each([
    ["/about", "About"],
    ["/build/create", "Create a build"],
    ["/user", "Users List"],
  ])("%s has the heading %s", async (path, name) => {
    await open(path)

    expect(screen.getByRole("heading", { name })).toBeInTheDocument()
  })

  describe("before a build is opened", () => {
    let requested: string[]

    beforeEach(() => {
      requested = []
      server.use(
        http.get(api("/users/alice/builds"), () =>
          HttpResponse.json({
            builds: ["a", "b"].map((slug) => thinBuild({ slug, title: slug })),
          })
        ),
        http.get(api("/builds/alice/:slug"), ({ params }) => {
          requested.push(params.slug as string)
          return HttpResponse.json(build)
        })
      )
    })

    // longer than the router waits before it preloads
    const rest = () => new Promise((resolve) => setTimeout(resolve, 100))

    it("downloads it once when the mouse moves on its link", async () => {
      const router = await open("/alice/builds")
      const preload = vi.spyOn(router, "preloadRoute")
      const link = screen.getByRole("link", { name: "a" })

      fireEvent.mouseEnter(link)
      for (const movement of [{ movementX: 1 }, { movementY: -1 }]) {
        fireEvent.mouseMove(link, movement)
        await rest()
      }

      await waitFor(() => expect(requested).toEqual(["a"]))
      expect(preload).toHaveBeenCalledOnce()
    })

    it("doesn't download it when its link scrolls under a resting mouse", async () => {
      await open("/alice/builds")
      const [a, b] = ["a", "b"].map((name) =>
        screen.getByRole("link", { name })
      )

      for (const link of [a, b]) {
        fireEvent.mouseEnter(link)
        fireEvent.mouseMove(link, { movementX: 0, movementY: 0 })
        await rest()
        if (link === a) fireEvent.mouseLeave(link)
      }
      fireEvent.mouseMove(b, { movementX: 1 })

      await waitFor(() => expect(requested).toEqual(["b"]))
    })

    it("downloads it when its link gets the keyboard focus", async () => {
      await open("/alice/builds")

      act(() => screen.getByRole("link", { name: "a" }).focus())

      await waitFor(() => expect(requested).toEqual(["a"]))
    })

    it("doesn't download it when a swipe starts on its link", async () => {
      servePayload(payload)
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(hover: none)",
        addListener: () => {},
      }))
      await open("/alice/builds")

      fireEvent.touchStart(screen.getByRole("link", { name: "a" }))
      await userEvent.click(screen.getByRole("link", { name: "b" }))

      expect(
        await screen.findByRole("heading", { name: "Solar field" })
      ).toBeInTheDocument()
      expect(requested).toEqual(["b"])
    })
  })
})
