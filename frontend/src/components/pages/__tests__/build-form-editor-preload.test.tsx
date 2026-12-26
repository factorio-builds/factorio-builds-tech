import { screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import {
  blueprint,
  blueprintPayload,
  encode,
  loggedIn,
} from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { api, server } from "../../../test/server"
import { stubImage } from "../../../test/stubImage"
import BuildFormPage from "../BuildFormPage"

// In its own file: once the module has loaded, it isn't requested again.
const requestEditor = vi.hoisted(() => vi.fn())

vi.mock("../../form/MarkdownEditor", () => {
  requestEditor()
  return { default: () => <textarea aria-label="Description" /> }
})

beforeEach(() => {
  stubImage()
})

async function paste(encoded: string) {
  const page = await renderWithProviders(<BuildFormPage type="CREATE" />, {
    preloadedState: loggedIn,
    url: "/build/create",
  })
  await page.user.click(screen.getByRole("textbox"))
  await page.user.paste(encoded)
  return page
}

const continueButton = () => screen.getByRole("button", { name: "Continue" })

it.each([
  ["something else", "not a blueprint"],
  ["a planner", encode({ upgrade_planner: { item: "upgrade-planner" } })],
])("doesn't load the editor after pasting %s", async (_, encoded) => {
  await paste(encoded)
  await new Promise((resolve) => setTimeout(resolve, 50))

  expect(continueButton()).toBeDisabled()
  expect(requestEditor).not.toHaveBeenCalled()
})

it("loads the editor before Continue, and again in the form if that failed", async () => {
  requestEditor.mockImplementationOnce(() => {
    throw new Error("offline")
  })
  server.use(
    http.put(api("/payloads"), () =>
      HttpResponse.json({
        payload: blueprintPayload(),
        extracted_slug: { slug: "solar-field" },
      })
    )
  )
  const { user } = await paste(encode({ blueprint: blueprint(["pipe"]) }))

  await waitFor(() => expect(requestEditor).toHaveBeenCalledTimes(1))
  await user.click(continueButton())

  expect(await screen.findByLabelText("Description")).toBeInTheDocument()
  expect(requestEditor).toHaveBeenCalledTimes(2)
})
