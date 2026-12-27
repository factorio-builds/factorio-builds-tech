import { act, renderHook, waitFor } from "@testing-library/react"
import { stubImage } from "../../test/stubImage"
import useImage from "../useImage"

describe("useImage", () => {
  it("does nothing without a source", () => {
    const { result } = renderHook(() => useImage(undefined))

    expect(result.current).toEqual({
      loaded: false,
      error: false,
      fetching: false,
    })
  })

  it("reports an image that loads", async () => {
    stubImage({ outcome: "load" })
    const { result } = renderHook(() => useImage("/a.png"))

    expect(result.current.fetching).toBe(true)
    await waitFor(() =>
      expect(result.current).toEqual({
        loaded: true,
        error: false,
        fetching: false,
      })
    )
  })

  it("reports an image that fails", async () => {
    stubImage({ outcome: "error" })
    const { result } = renderHook(() => useImage("/a.png"))

    await waitFor(() =>
      expect(result.current).toEqual({
        loaded: false,
        error: true,
        fetching: false,
      })
    )
  })

  it("ignores the previous image after the source changes", () => {
    const { instances } = stubImage({ outcome: "pending" })
    const { result, rerender } = renderHook(({ src }) => useImage(src), {
      initialProps: { src: "/a.png" },
    })

    rerender({ src: "/b.png" })
    act(() => instances[1].settle("load"))
    expect(result.current.loaded).toBe(true)

    rerender({ src: "/c.png" })
    act(() => instances[1].settle("load"))
    expect(result.current.loaded).toBe(false)
  })

  describe("with retry", () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

    it("loads an image that failed again, until it loads", async () => {
      const { instances } = stubImage({ outcome: "pending" })
      const { result } = renderHook(() => useImage("/a.png", { retry: true }))

      act(() => instances[0].settle("error"))
      expect(result.current.error).toBe(true)
      await wait(2_000)
      act(() => instances[1].settle("load"))
      await wait(600_000)

      expect(result.current).toEqual({
        loaded: true,
        error: false,
        fetching: false,
      })
      expect(instances).toHaveLength(2)
    })

    it("gives up in the end", async () => {
      const { instances } = stubImage({ outcome: "error" })
      const { result } = renderHook(() => useImage("/a.png", { retry: true }))

      await wait(600_000)

      expect(result.current.error).toBe(true)
      expect(instances).toHaveLength(6)
    })

    it("doesn't wait once the connection is back", async () => {
      const { instances } = stubImage({ outcome: "error" })
      renderHook(() => useImage("/a.png", { retry: true }))
      await wait(0)
      expect(instances).toHaveLength(1)

      act(() => void window.dispatchEvent(new Event("online")))
      await wait(0)

      expect(instances).toHaveLength(2)
    })

    it("stops when it isn't needed anymore", async () => {
      const { instances } = stubImage({ outcome: "error" })
      const { unmount } = renderHook(() => useImage("/a.png", { retry: true }))
      await wait(0)

      unmount()
      window.dispatchEvent(new Event("online"))
      await wait(600_000)

      expect(instances).toHaveLength(1)
    })
  })

  it("loads a failed image once without retry", async () => {
    vi.useFakeTimers()
    const { instances } = stubImage({ outcome: "error" })
    renderHook(() => useImage("/a.png"))

    await act(() => vi.advanceTimersByTimeAsync(600_000))
    vi.useRealTimers()

    expect(instances).toHaveLength(1)
  })
})
