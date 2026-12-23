// @vitest-environment node
import { alice } from "../../test/fixtures"
import { HYDRATE, makeStore } from "../store"

describe("store", () => {
  it("logs a user in and out", () => {
    const store = makeStore()
    expect(store.getState().auth.user).toBeNull()

    store.dispatch({ type: "SET_USER", payload: alice })
    expect(store.getState().auth.user).toEqual(alice)

    store.dispatch({ type: "UNSET_USER" })
    expect(store.getState().auth.user).toBeNull()
  })

  it("closes the sidebar", () => {
    const store = makeStore({
      layout: { sidebar: true, header: { init: false } },
    })

    store.dispatch({ type: "SET_SIDEBAR", payload: false })

    expect(store.getState().layout.sidebar).toBe(false)
  })

  it("stores the header height", () => {
    const store = makeStore()

    store.dispatch({ type: "SET_HEADER", payload: 42 })

    expect(store.getState().layout.header).toEqual({ init: true, height: 42 })
  })

  it("replaces only the hydrated slices", () => {
    const store = makeStore({ auth: { user: alice } })
    const layout = { sidebar: true, header: { init: false as const } }

    store.dispatch({ type: HYDRATE, payload: { layout } })

    expect(store.getState().layout).toEqual(layout)
    expect(store.getState().auth.user).toEqual(alice)
  })
})
