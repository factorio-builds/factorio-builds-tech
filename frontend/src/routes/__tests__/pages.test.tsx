import { act, render, screen } from "@testing-library/react"
import { RouterProvider } from "@tanstack/react-router"
import { http, HttpResponse } from "msw"
import { getRouter } from "../../router"
import { blueprintPayload, fullBuild, thinBuild } from "../../test/fixtures"
import { api, server, servePayload } from "../../test/server"
import { stubImage } from "../../test/stubImage"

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
    http.get(api("/builds/alice/solar-field"), () => HttpResponse.json(build))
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
  })

  it("/$user/$slug shows a build", async () => {
    serveBuild()

    await open("/alice/solar-field")

    expect(
      screen.getByRole("heading", { name: "Solar field" })
    ).toBeInTheDocument()
  })

  it("/$user/$slug/edit shows the form", async () => {
    serveBuild()

    await open("/alice/solar-field/edit")

    expect(await screen.findByLabelText(/^Title/)).toHaveValue("Solar field")
  })

  it("/$user/$slug/edit doesn't put the blueprint in the HTML", async () => {
    serveBuild()

    const router = await open("/alice/solar-field/edit")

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
})
