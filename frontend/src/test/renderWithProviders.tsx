import { ReactElement } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  Outlet,
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { act, render, RenderResult } from "@testing-library/react"
import userEvent, { UserEvent } from "@testing-library/user-event"
import { Provider as ReduxProvider } from "react-redux"
import { MediaContextProvider } from "../design/styles/media"
import { IStoreState, makeStore, TStore } from "../redux/store"

interface IOptions {
  preloadedState?: Partial<IStoreState>
  // the current URL
  url?: string
  // the route pattern `ui` is mounted on, for components that read params
  path?: string
  // use the real `window.history`, for code that goes around the router
  browserHistory?: boolean
}

interface IResult extends RenderResult {
  store: TStore
  user: UserEvent
  currentUrl: () => string
}

export async function renderWithProviders(
  ui: ReactElement,
  { preloadedState, url = "/", path, browserHistory }: IOptions = {}
): Promise<IResult> {
  const store = makeStore(preloadedState)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <ReduxProvider store={store}>
          <MediaContextProvider>{path ? <Outlet /> : ui}</MediaContextProvider>
        </ReduxProvider>
      </QueryClientProvider>
    ),
    notFoundComponent: () => null,
  })
  if (browserHistory) window.history.replaceState(null, "", url)
  const router = createRouter({
    routeTree: path
      ? rootRoute.addChildren([
          createRoute({
            getParentRoute: () => rootRoute,
            path,
            component: () => ui,
          }),
        ])
      : rootRoute,
    history: browserHistory
      ? createBrowserHistory()
      : createMemoryHistory({ initialEntries: [url] }),
  })

  await router.load()
  const user = userEvent.setup()
  let result!: RenderResult
  await act(async () => {
    result = render(<RouterProvider router={router as never} />)
  })

  return {
    ...result,
    store,
    user,
    currentUrl: () => router.state.location.href,
  }
}
