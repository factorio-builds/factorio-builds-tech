import { alice } from "../../test/fixtures"
import { ESortDirection, ESortType } from "../../types"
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

  it("sets the search query and the sort order", () => {
    const store = makeStore()
    const sort = { type: ESortType.CREATED, direction: ESortDirection.DESC }

    store.dispatch({ type: "SET_QUERY", payload: "solar" })
    store.dispatch({ type: "SET_SORT", payload: sort })

    expect(store.getState().filters).toMatchObject({ query: "solar", sort })
  })

  it("toggles only the given tag", () => {
    const store = makeStore()
    const selected = () =>
      store
        .getState()
        .filters.tags.filter((tag) => tag.isSelected)
        .map((tag) => tag.name)
    const toggle = () =>
      store.dispatch({
        type: "TOGGLE_FILTER",
        payload: { group: "power", name: "solar" },
      })

    toggle()
    expect(selected()).toEqual(["solar"])

    toggle()
    expect(selected()).toEqual([])
  })

  it("opens and closes the sidebar", () => {
    const store = makeStore()

    store.dispatch({ type: "TOGGLE_SIDEBAR" })
    expect(store.getState().layout.sidebar).toBe(true)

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
