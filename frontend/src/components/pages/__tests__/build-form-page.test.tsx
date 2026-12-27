import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import pako from "pako"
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
import { api, server, servePayload } from "../../../test/server"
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

const fileInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>("input[type=file]")!

const png = (name: string) => new File(["pixels"], name, { type: "image/png" })

const button = (name: string | RegExp) => screen.getByRole("button", { name })

async function openForm(encoded = single, payload?: IFullPayload) {
  acceptPayload(payload)
  const page = await paste(encoded)
  await page.user.click(button("Continue"))
  await screen.findByLabelText(/^Title/)
  return page
}

async function openSavableForm() {
  const page = await openForm()
  await waitFor(() => expect(button("Save build")).toBeEnabled())
  return page
}

function captureForm(method: "post" | "patch", url: string) {
  const forms: Array<Record<string, FormDataEntryValue>> = []
  server.use(
    http[method](url, async ({ request }) => {
      expect(request.headers.get("authorization")).toBe("Bearer token-of-alice")
      forms.push(Object.fromEntries(await request.formData()))
      return HttpResponse.json({
        slug: "solar-field",
        owner: { username: "alice" },
      })
    })
  )
  return forms
}

const unreachable =
  "Error: could not reach the server. Nothing you entered is lost: check your connection and try again."

type TLoseConnection = (method: "put" | "post", url: string) => () => void

const connectionLosses: Array<[string, TLoseConnection]> = [
  [
    "the request fails",
    (method, url) => {
      server.use(http[method](url, () => HttpResponse.error()))
      return () => {}
    },
  ],
  [
    "the browser is offline",
    (method, url) => {
      server.use(http[method](url, () => HttpResponse.error()))
      act(() => onlineManager.setOnline(false))
      return () => act(() => onlineManager.setOnline(true))
    },
  ],
]

afterEach(() => onlineManager.setOnline(true))

describe("pasting a blueprint string", () => {
  it("cannot continue with something else", async () => {
    await paste("not a blueprint")

    expect(button("Continue")).toBeDisabled()
  })

  it.each(["upgrade_planner", "deconstruction_planner"])(
    "explains that a %s can't be published",
    async (type) => {
      await paste(encode({ [type]: { item: type, settings: {} } }))

      expect(screen.getByRole("alert")).toHaveTextContent(/not planners/)
      expect(button("Continue")).toBeDisabled()
    }
  )

  it("describes a single blueprint", async () => {
    await paste(single)

    expect(screen.getByText("Solar field")).toBeInTheDocument()
    expect(screen.getByText("2").parentElement).toHaveTextContent(
      "totalling 2 entities.Found a single blueprint."
    )
    expect(button("Continue")).toBeEnabled()
  })

  it("decodes the string once", async () => {
    const inflate = vi.spyOn(pako, "inflate")

    await paste(single)

    expect(button("Continue")).toBeEnabled()
    // the empty field was decoded before the paste
    const pasted = inflate.mock.calls.filter(
      ([data]) => (data as Uint8Array).length > 0
    )
    expect(pasted).toHaveLength(1)
  })

  it("describes a book", async () => {
    await paste(
      encode({
        blueprint_book: book([
          blueprint(["pipe", "pipe"]),
          blueprint(["pipe"]),
        ]),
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

  it.each(connectionLosses)(
    "keeps the string and can continue later when %s",
    async (_, loseConnection) => {
      vi.spyOn(console, "error").mockImplementation(() => {})
      const restoreConnection = loseConnection("put", api("/payloads"))
      const { user } = await paste(single)

      await user.click(button("Continue"))

      expect(await screen.findByText(unreachable)).toBeInTheDocument()
      expect(screen.getByRole("textbox")).toHaveValue(single)

      restoreConnection()
      acceptPayload()
      await user.click(button("Continue"))

      expect(await screen.findByLabelText(/^Title/)).toHaveValue("Solar field")
    }
  )
})

describe("creating a build", () => {
  it("fills the form from the blueprint", async () => {
    await openForm()

    expect(screen.getByLabelText(/^Title/)).toHaveValue("Solar field")
    expect(screen.getByLabelText(/^Slug/)).toHaveValue("solar-field")
    expect(await screen.findByLabelText("Description")).toHaveValue(
      "Day and night"
    )
    expect(button("Power 1")).toBeInTheDocument()
  })

  it("saves the build and opens it", async () => {
    const forms = captureForm("post", api("/builds"))
    const { user, currentUrl } = await openForm()

    await user.clear(screen.getByLabelText(/^Title/))
    await user.click(screen.getByLabelText(/^Title/))
    await user.paste("Better solar field")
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

  it("can be saved without a change", async () => {
    await openForm()

    await waitFor(() => expect(button("Save build")).toBeEnabled())
  })

  it("cannot be saved without a title", async () => {
    await openForm(
      encode({ blueprint: blueprint(["solar-panel"], { label: "" }) })
    )

    expect(screen.getByLabelText(/^Title/)).toHaveValue("")
    expect(button("Save build")).toBeDisabled()
  })

  it("cannot be saved after clearing the title", async () => {
    const { user } = await openSavableForm()

    await user.clear(screen.getByLabelText(/^Title/))

    await waitFor(() => expect(button("Save build")).toBeDisabled())
  })

  it("waits for the render", async () => {
    const { instances } = stubImage({ outcome: "pending" })
    const { user } = await openForm()
    await user.type(screen.getByLabelText(/^Title/), "!")

    expect(
      screen.getByText(/Blueprint image is still rendering/)
    ).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()

    act(() => instances.forEach((image) => image.settle("load")))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
  })

  it("asks for another cover when the render fails", async () => {
    stubImage({ outcome: "error" })
    await openForm()

    expect(
      await screen.findByText(/couldn't be rendered. Pick a custom cover/)
    ).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()
  })

  it("shows an error when saving fails, and stays on the page", async () => {
    server.use(
      http.post(api("/builds"), () => HttpResponse.json({}, { status: 400 }))
    )
    const { user, currentUrl } = await openSavableForm()

    await user.click(button("Save build"))

    expect(
      await screen.findByText("Error: something unexpected happened.")
    ).toBeInTheDocument()
    expect(currentUrl()).toBe("/build/create")
  })

  it.each(connectionLosses)(
    "keeps the form and can be saved later when %s",
    async (_, loseConnection) => {
      const { user, currentUrl } = await openSavableForm()
      await user.click(screen.getByLabelText(/^Title/))
      await user.paste(" v2")
      await waitFor(() => expect(button("Save build")).toBeEnabled())
      const restoreConnection = loseConnection("post", api("/builds"))

      await user.click(button("Save build"))

      expect(await screen.findByText(unreachable)).toBeInTheDocument()
      expect(screen.getByLabelText(/^Title/)).toHaveValue("Solar field v2")
      expect(screen.getByLabelText("Description")).toHaveValue("Day and night")

      restoreConnection()
      const forms = captureForm("post", api("/builds"))
      await waitFor(() => expect(button("Save build")).toBeEnabled())
      await user.click(button("Save build"))

      await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
      expect(forms).toHaveLength(1)
      expect(forms[0]).toMatchObject({
        title: "Solar field v2",
        description: "Day and night",
      })
    }
  )

  describe("when the blueprint is already published", () => {
    const refuse = (details: Record<string, string> = {}) =>
      server.use(
        http.post(api("/builds"), () =>
          HttpResponse.json(
            {
              type: "DuplicateHash",
              details: {
                owner_id: loggedIn.auth!.user!.id,
                owner_slug: "alice",
                slug: "solar-field",
                ...details,
              },
            },
            { status: 409 }
          )
        ),
        http.get(api("/builds/alice/solar-field"), () =>
          HttpResponse.json(fullBuild(blueprintPayload()))
        )
      )

    const saveWithoutAnswer = async () => {
      const page = await openSavableForm()
      server.use(http.post(api("/builds"), () => HttpResponse.error()))
      await page.user.click(button("Save build"))
      expect(await screen.findByText(unreachable)).toBeInTheDocument()
      return page
    }

    it("opens the build if the answer to the first try was lost", async () => {
      const { user, currentUrl } = await saveWithoutAnswer()
      refuse()

      await user.click(button("Save build"))

      await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
    })

    it.each([
      ["somebody else's", { owner_id: "bob", owner_slug: "bob" }],
      ["an older one", { slug: "my-first-field" }],
    ])("shows an error if the build is %s", async (_, details) => {
      const { user, currentUrl } = await saveWithoutAnswer()
      refuse(details)

      await user.click(button("Save build"))

      expect(
        await screen.findByText("Error: something unexpected happened.")
      ).toBeInTheDocument()
      expect(currentUrl()).toBe("/build/create")
    })

    it("shows an error if the first try is refused", async () => {
      const { user, currentUrl } = await openSavableForm()
      refuse()

      await user.click(button("Save build"))

      expect(
        await screen.findByText("Error: something unexpected happened.")
      ).toBeInTheDocument()
      expect(currentUrl()).toBe("/build/create")
    })
  })

  it("goes to the cover page without saving", async () => {
    const forms = captureForm("post", api("/builds"))
    const { user } = await openSavableForm()

    await user.click(button("pick cover image"))

    expect(await screen.findByLabelText("Use the rendered image")).toBeChecked()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(forms).toHaveLength(0)
  })

  it("uses a render of one of the blueprints as the cover of a book", async () => {
    const { instances } = stubImage()
    const forms = captureForm("post", api("/builds"))
    const { user } = await openForm(
      encode({
        blueprint_book: book([blueprint(["solar-panel", "accumulator"])]),
      }),
      bookPayload([blueprintPayload({ hash: "first" })])
    )
    await user.click(button(/^2 ?Cover/))
    expect(button("Save build")).toBeDisabled()

    await user.click(screen.getByLabelText("Pick a rendered image"))
    await user.click(button("expand"))
    await user.click(button("Select render"))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    expect(forms[0]).toMatchObject({ "cover[hash]": "first" })
    // the row and the check before saving load the same small image
    expect(new Set(instances.map((image) => image.src))).toEqual(
      new Set([api("/images/renderings/first?width=600&format=jpg&quality=75")])
    )
  })

  it("neither asks for the strings of a book nor needs them", async () => {
    const forms = captureForm("post", api("/builds"))
    const requests: string[] = []
    const answer = JSON.stringify(
      {
        payload: bookPayload([
          bookPayload([blueprintPayload({ hash: "nested", label: "Nested" })]),
        ]),
        extracted_slug: { slug: "power-book" },
      },
      (key, value) => (key === "encoded" ? undefined : value)
    )
    server.use(
      http.put(api("/payloads"), ({ request }) => {
        requests.push(request.url)
        return HttpResponse.json(JSON.parse(answer))
      })
    )
    const { user } = await paste(
      encode({
        blueprint_book: book([blueprint(["solar-panel", "accumulator"])]),
      })
    )
    await user.click(button("Continue"))
    await user.click(await screen.findByRole("button", { name: /^2 ?Cover/ }))
    await user.click(screen.getByLabelText("Pick a rendered image"))
    await user.click(button("expand"))
    await user.click(screen.getAllByRole("button", { name: "expand" })[1])
    await user.click(button("Select render"))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    expect(requests).toEqual([api("/payloads?include_encoded=false")])
    expect(forms[0]).toMatchObject({
      title: "Power book",
      slug: "power-book",
      hash: "hash-of-book",
      "cover[hash]": "nested",
    })
  })

  it("uploads a custom cover", async () => {
    const forms = captureForm("post", api("/builds"))
    const { user, container } = await openForm()
    await user.click(button(/^2 ?Cover/))
    await user.click(screen.getByLabelText("Upload a custom image"))

    await user.upload(fileInput(container), png("cover.png"))
    expect(await screen.findByText("This looks perfect")).toBeInTheDocument()
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    const file = forms[0]["cover.file"] as File
    expect(file.name).toBe("cover.png")
    expect(await file.text()).toBe("pixels")
    expect(forms[0]).not.toHaveProperty("cover[hash]")
  })

  it("can't be saved before the custom cover is ready", async () => {
    const { user, container } = await openSavableForm()
    await user.click(button(/^2 ?Cover/))

    await user.click(screen.getByLabelText("Upload a custom image"))
    expect(await screen.findByText(/^Pick a cover image/)).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()

    const { instances } = stubImage({ outcome: "pending" })
    await user.upload(fileInput(container), png("cover.png"))
    expect(await screen.findByText(/is being prepared/)).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()

    await waitFor(() => expect(instances).toHaveLength(1))
    act(() => instances[0].settle("load"))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    expect(screen.queryByText(/is being prepared/)).not.toBeInTheDocument()
  })

  it("asks for another cover when the picked file isn't an image", async () => {
    const { user, container } = await openSavableForm()
    await user.click(button(/^2 ?Cover/))
    await user.click(screen.getByLabelText("Upload a custom image"))

    const { instances } = stubImage({ outcome: "error" })
    await user.upload(fileInput(container), png("broken.png"))

    await waitFor(() => expect(instances).toHaveLength(1))
    expect(await screen.findByText(/^Pick a cover image/)).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()
  })
})

describe("editing a build", () => {
  it("shows the form once a long outage is over", async () => {
    const payload = blueprintPayload()
    let requests = 0
    server.use(
      http.get(api(`/payloads/${payload.hash}`), () => {
        requests++
        return HttpResponse.error()
      })
    )
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await renderWithProviders(
      <BuildFormPage type="EDIT" build={fullBuild(payload)} />,
      { preloadedState: loggedIn, url: "/alice/solar-field/edit" }
    )
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(requests).toBeGreaterThan(5)
    expect(screen.queryByLabelText(/^Title/)).not.toBeInTheDocument()

    servePayload(payload)
    await act(() => vi.advanceTimersByTimeAsync(8_000))
    vi.useRealTimers()

    expect(await screen.findByLabelText(/^Title/)).toBeInTheDocument()
  })

  it("waits for a new cover before it can be saved", async () => {
    const payload = blueprintPayload()
    const build = fullBuild(payload)
    servePayload(payload)
    const forms = captureForm("patch", build._links.self.href)
    const { user, container } = await renderWithProviders(
      <BuildFormPage type="EDIT" build={build} />,
      { preloadedState: loggedIn, url: "/alice/solar-field/edit" }
    )
    await user.click(await screen.findByRole("button", { name: /^2 ?Cover/ }))
    await waitFor(() => expect(button("Save build")).toBeEnabled())

    const { instances } = stubImage({ outcome: "pending" })
    await user.upload(fileInput(container), png("new.png"))
    expect(await screen.findByText(/is being prepared/)).toBeInTheDocument()
    expect(button("Save build")).toBeDisabled()

    await waitFor(() => expect(instances).toHaveLength(1))
    act(() => instances[0].settle("load"))
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(forms).toHaveLength(1))
    expect((forms[0]["cover.file"] as File).name).toBe("new.png")
  })

  it("saves the changed fields, but not the slug", async () => {
    const payload = blueprintPayload()
    const build = fullBuild(payload)
    servePayload(payload)
    const forms = captureForm("patch", build._links.self.href)
    const { user, currentUrl } = await renderWithProviders(
      <BuildFormPage type="EDIT" build={build} />,
      { preloadedState: loggedIn, url: "/alice/solar-field/edit" }
    )

    expect(await screen.findByLabelText(/^Slug/)).toHaveAttribute("readonly")
    await user.click(screen.getByLabelText(/^Title/))
    await user.paste(" v2")
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
    expect(forms[0]).toMatchObject({
      title: "Solar field v2",
      description: "Perfect **ratio**.",
      "tags[0]": "/power/solar",
    })
    expect(forms[0]).not.toHaveProperty("slug")
    expect(
      Object.keys(forms[0]).filter((key) => key.startsWith("cover"))
    ).toEqual([])
  })

  it("keeps the changes and can be saved later when the request fails", async () => {
    const payload = blueprintPayload()
    const build = fullBuild(payload)
    servePayload(payload)
    server.use(http.patch(build._links.self.href, () => HttpResponse.error()))
    const { user, currentUrl } = await renderWithProviders(
      <BuildFormPage type="EDIT" build={build} />,
      { preloadedState: loggedIn, url: "/alice/solar-field/edit" }
    )
    await user.click(await screen.findByLabelText(/^Title/))
    await user.paste(" v2")
    await waitFor(() => expect(button("Save build")).toBeEnabled())

    await user.click(button("Save build"))

    expect(await screen.findByText(unreachable)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Solar field v2")

    const forms = captureForm("patch", build._links.self.href)
    await waitFor(() => expect(button("Save build")).toBeEnabled())
    await user.click(button("Save build"))

    await waitFor(() => expect(currentUrl()).toBe("/alice/solar-field"))
    expect(forms[0]).toMatchObject({ title: "Solar field v2" })
  })
})
