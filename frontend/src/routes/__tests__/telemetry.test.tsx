import { act, render } from "@testing-library/react"
import { RouterProvider } from "@tanstack/react-router"
import { http, HttpResponse } from "msw"
import { getRouter } from "../../router"
import { server } from "../../test/server"
import { publicRuntimeConfig } from "../../utils/config"

const telemetry = vi.hoisted(() => ({ loaded: false, init: vi.fn() }))

vi.mock("../../lib/appInsights", () => {
  telemetry.loaded = true
  return { initAppInsights: telemetry.init }
})

async function open() {
  server.use(
    http.get("*/api/auth/me", () => HttpResponse.json(null, { status: 401 }))
  )
  // The root route renders <html>, and React warns that it is inside a <div>.
  vi.spyOn(console, "error").mockImplementation(() => {})
  window.history.replaceState(null, "", "/about")
  const router = getRouter()
  await router.load()
  await act(async () => {
    render(<RouterProvider router={router} />)
  })
}

afterEach(() => {
  publicRuntimeConfig.enableApplicationInsights = "false"
  publicRuntimeConfig.instrumentationKey = ""
})

it("telemetry isn't loaded while it's off", async () => {
  await open()

  expect(telemetry.loaded).toBe(false)
})

it("telemetry starts when it's on", async () => {
  publicRuntimeConfig.enableApplicationInsights = "true"
  publicRuntimeConfig.instrumentationKey = "key"

  await open()

  await vi.waitFor(() => expect(telemetry.init).toHaveBeenCalledWith("key"))
})
