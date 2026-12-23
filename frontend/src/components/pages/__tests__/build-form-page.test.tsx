import { screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import {
  blueprint,
  blueprintPayload,
  book,
  bookPayload,
  encode,
  fullBuild,
  loggedIn,
} from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server } from "../../../test/server"
import { stubImage } from "../../../test/stubImage"
import { IFullPayload } from "../../../types/models"
import BuildFormPage from "../BuildFormPage"

// The real editor needs a layout engine.
vi.mock("../../form/MarkdownEditor", () => ({
  default: (props: { value: string; onChange: (value: string) => void }) => (
    <textarea
      aria-label="Description"
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  ),
}))

beforeEach(() => {
  stubImage()
  URL.createObjectURL = () => "blob:preview"
})
afterEach(() => vi.unstubAllGlobals())

const single = encode({
  blueprint: blueprint(["solar-panel", "accumulator"], {
    description: "Day and night",
  }),
})

function acceptPayload(payload: IFullPayload = blueprintPayload()) {
  server.use(
    http.put(api("/payloads"), () =>
      HttpResponse.json({
        payload,
        extracted_slug: {
          slug: "solar-field",
          is_valid: true,
          is_available: true,
        },
      })
    )
  )
}

async function paste(encoded: string) {
  const page = await renderWithProviders(<BuildFormPage type="CREATE" />, {
    preloadedState: loggedIn,
    url: "/build/create",
  })
  await page.user.click(screen.getByRole("textbox"))
  await page.user.paste(encoded)
  return page
}

const button = (name: string) => screen.getByRole("button", { name })

// jsdom's FormData does not survive the trip through fetch, so read it before.
function captureForm(method: string, url: string) {
  const forms: Array<Record<string, FormDataEntryValue>> = []
  const original = globalThis.fetch
  vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
    if (init.method !== method || input !== url) return original(input, init)
    forms.push(Object.fromEntries(init.body as FormData))
    return Promise.resolve(
      HttpResponse.json({ slug: "solar-field", owner: { username: "alice" } })
    )
  })
  return forms
}

describe("pasting a blueprint string", () => {
  it("cannot continue with something else", async () => {
    await paste("not a blueprint")

    expect(button("Continue")).toBeDisabled()
  })

  it("describes a single blueprint", async () => {
    await paste(single)

    expect(screen.getByText("Solar field")).toBeInTheDocument()
    expect(screen.getByText("2").parentElement).toHaveTextContent(
      "totalling 2 entities.Found a single blueprint."
    )
    expect(button("Continue")).toBeEnabled()
  })

  it("describes a book", async () => {
    await paste(
      encode({
        blueprint_book: book([blueprint(["pipe", "pipe"]), blueprint(["pipe"])]),
      })
    )

    expect(screen.getByText("blueprint book").parentElement).toHaveTextContent(
      "totalling 3 entities.Found a blueprint book, with 2 blueprints."
    )
  })

  it.each([
    [401, "Error: unauthentified, please log in."],
    [500, "Error: something unexpected happened."],
  ])("explains a %i from the API", async (status, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    server.use(
      http.put(api("/payloads"), () => HttpResponse.json({}, { status }))
    )
    const { user } = await paste(single)

    await user.click(button("Continue"))

    expect(await screen.findByText(message)).toBeInTheDocument()
  })
})

describe("creating a build", () => {
  it("fills the form from the blueprint", async () => {
    acceptPayload()
    const { user } = await paste(single)

    await user.click(button("Continue"))

    expect(await screen.findByLabelText(/^Title/)).toHaveValue("Solar field")
    expect(screen.getByLabelText(/^Slug/)).toHaveValue("solar-field")
    expect(await screen.findByLabelText("Description")).toHaveValue(
      "Day and night"
    )
    expect(button("Power 1")).toBeInTheDocument()
  })

  it("saves the build and opens it", async () => {
    acceptPayload()
    const forms = captureForm("POST", api("/builds"))
    const { user, currentUrl } = await paste(single)
    await user.click(button("Continue"))

    const title = await screen.findByLabelText(/^Title/)
    await user.clear(title)
    await user.type(title, "Better solar field")
    await user.click(button("Power 1"))
    await user.click(screen.getByRole("checkbox", { name: "nuclear" }))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
    expect(forms).toHaveLength(1)
    expect(forms[0]).toMatchObject({
      title: "Better solar field",
      slug: "solar-field",
      hash: "hash-of-blueprint",
      description: "Day and night",
      "tags[0]": "/power/solar",
      "tags[1]": "/power/nuclear",
      "cover[hash]": "hash-of-blueprint",
    })
  })

  it("cannot be saved without a title", async () => {
    acceptPayload()
    const { user } = await paste(
      encode({ blueprint: blueprint(["solar-panel"], { label: "" }) })
    )

    await user.click(button("Continue"))

    expect(await screen.findByLabelText(/^Title/)).toHaveValue("")
    expect(button("Save build")).toBeDisabled()
  })

  // Bug: every change validates twice, and the second time with the old value.
  // The errors are always one change behind.
  it.fails("cannot be saved after clearing the title", async () => {
    acceptPayload()
    const { user } = await paste(single)
    await user.click(button("Continue"))
    await user.type(await screen.findByLabelText(/^Title/), "!")
    await waitFor(() => expect(button("Save build")).toBeEnabled())

    await user.clear(screen.getByLabelText(/^Title/))

    await waitFor(() => expect(button("Save build")).toBeDisabled())
  })

  it("waits for the render", async () => {
    stubImage({ outcome: "pending" })
    acceptPayload()
    const { user } = await paste(single)

    await user.click(button("Continue"))

    expect(
      await screen.findByText(/Blueprint image is still rendering/)
    ).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()
  })

  it("shows an error when saving fails, and stays on the page", async () => {
    acceptPayload()
    server.use(
      http.post(api("/builds"), () => HttpResponse.json({}, { status: 400 }))
    )
    const { user, currentUrl } = await paste(single)
    await user.click(button("Continue"))
    await user.type(await screen.findByLabelText(/^Title/), "!")
    await waitFor(() => expect(button("Save build")).toBeEnabled())

    await user.click(button("Save build"))

    expect(
      await screen.findByText("Error: something unexpected happened.")
    ).toBeInTheDocument()
    expect(currentUrl()).toBe("/build/create")
  })

  // Bug: the button has no type, so it submits the form and publishes the build.
  it.fails("goes to the cover page without saving", async () => {
    acceptPayload()
    const forms = captureForm("POST", api("/builds"))
    const { user } = await paste(single)
    await user.click(button("Continue"))
    await user.type(await screen.findByLabelText(/^Title/), "!")
    await waitFor(() => expect(button("Save build")).toBeEnabled())

    await user.click(button("pick cover image"))

    expect(
      await screen.findByLabelText("Use the rendered image")
    ).toBeChecked()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(forms).toHaveLength(0)
  })

  it("uses a render of one of the blueprints as the cover of a book", async () => {
    acceptPayload(bookPayload([blueprintPayload({ hash: "first" })]))
    const forms = captureForm("POST", api("/builds"))
    const { user } = await paste(
      encode({
        blueprint_book: book([blueprint(["solar-panel", "accumulator"])]),
      })
    )
    await user.click(button("Continue"))
    await user.click(await screen.findByRole("button", { name: /^2 ?Cover/ }))
    expect(button("Save build")).toBeDisabled()

    await user.click(screen.getByLabelText("Pick a rendered image"))
    await user.click(button("expand"))
    await user.click(button("Select render"))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    expect(forms[0]).toMatchObject({ "cover[hash]": "first" })
  })

  it("uploads a custom cover", async () => {
    acceptPayload()
    const forms = captureForm("POST", api("/builds"))
    const { user, container } = await paste(single)
    await user.click(button("Continue"))
    await user.click(await screen.findByRole("button", { name: /^2 ?Cover/ }))
    await user.click(screen.getByLabelText("Upload a custom image"))

    const file = new File(["pixels"], "cover.png", { type: "image/png" })
    await user.upload(
      container.querySelector<HTMLInputElement>("input[type=file]")!,
      file
    )
    expect(await screen.findByText("This looks perfect")).toBeInTheDocument()
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    expect((forms[0]["cover.file"] as File).name).toBe("cover.png")
    expect(forms[0]).not.toHaveProperty("cover[hash]")
  })
})

describe("editing a build", () => {
  it("saves the changed fields, but not the slug", async () => {
    const payload = blueprintPayload()
    const build = fullBuild(payload)
    server.use(
      http.get(api(`/payloads/${payload.hash}`), () =>
        HttpResponse.json(payload)
      )
    )
    const forms = captureForm("PATCH", build._links.self.href)
    const { user, currentUrl } = await renderWithProviders(
      <BuildFormPage type="EDIT" build={build} />,
      { preloadedState: loggedIn, url: "/alice/solar-field/edit" }
    )

    expect(await screen.findByLabelText(/^Slug/)).toHaveAttribute("readonly")
    await user.type(screen.getByLabelText(/^Title/), " v2")
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
    expect(forms[0]).toMatchObject({
      title: "Solar field v2",
      description: "Perfect **ratio**.",
      "tags[0]": "/power/solar",
    })
    expect(forms[0]).not.toHaveProperty("slug")
  })
})
