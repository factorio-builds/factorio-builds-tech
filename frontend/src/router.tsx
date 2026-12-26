import { createRouter as createTanStackRouter } from "@tanstack/react-router"
import { dehydrate, hydrate, QueryClient } from "@tanstack/react-query"
import { routeTree } from "./routeTree.gen"

export interface RouterContext {
  queryClient: QueryClient
}

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
      },
    },
  })

  return createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    // On a touch screen the router preloads when the finger lands, so every
    // swipe that starts on a card would download that build.
    defaultPreload: globalThis.matchMedia?.("(hover: none)").matches
      ? false
      : "intent",
    context: { queryClient } satisfies RouterContext,
    // Hands the data that loaders fetched on the server to the browser. Without
    // it, the first client render has no data and doesn't match the HTML.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- keys and data are typed as unknown, but they're JSON
    dehydrate: (): { queryClientState: any } => ({
      queryClientState: dehydrate(queryClient),
    }),
    hydrate: ({ queryClientState }) => hydrate(queryClient, queryClientState),
  })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
