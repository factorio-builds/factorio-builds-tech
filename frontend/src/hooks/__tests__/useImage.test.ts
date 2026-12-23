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
})
