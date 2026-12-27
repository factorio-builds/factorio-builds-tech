import { act } from "@testing-library/react"
import { renderWithProviders } from "../../test/renderWithProviders"
import AuthSync from "../AuthSync"

const session = () =>
  Response.json({ user: { sub: "1", username: "alice" }, accessToken: "token" })

describe("AuthSync", () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(console, "error").mockImplementation(() => {})
    fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  it("loads the user once a long outage is over", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    const { store } = await renderWithProviders(<AuthSync />)
    await wait(120_000)
    expect(store.getState().auth.user).toBeNull()

    fetchMock.mockImplementation(async () => session())
    await wait(8_000)

    expect(store.getState().auth.user).toMatchObject({ username: "alice" })
  })

  it("gives up when the server answers with an error", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 500 }))
    await renderWithProviders(<AuthSync />)

    await wait(120_000)

    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it("asks once when nobody is logged in", async () => {
    fetchMock.mockImplementation(async () => Response.json(null, { status: 401 }))
    const { store } = await renderWithProviders(<AuthSync />)

    await wait(120_000)

    expect(store.getState().auth.user).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
