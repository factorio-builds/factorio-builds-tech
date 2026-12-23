import { Blob } from "node:buffer"
import "@testing-library/jest-dom/vitest"
import { server } from "./server"

let undeclared: string[] = []

beforeAll(async () => {
  server.listen({
    onUnhandledRequest: ({ method, url }) => {
      undeclared.push(`${method} ${url}`)
      throw new Error(`No handler for ${method} ${url}`)
    },
  })

  if (typeof window !== "undefined") await acceptJsdomFormData()
})
afterEach(() => {
  server.resetHandlers()

  // The app turns a failed request into an error message, so the error thrown
  // above does not reach the test.
  const requests = undeclared
  undeclared = []
  expect(requests, "requests without a handler").toEqual([])
})
afterAll(() => server.close())

// Node's fetch sends jsdom's FormData as the text "[object FormData]".
async function acceptJsdomFormData() {
  const NodeFormData = (await new Response(new URLSearchParams()).formData())
    .constructor as typeof FormData
  const send = globalThis.fetch

  globalThis.fetch = async (input, init) => {
    if (!(init?.body instanceof FormData)) return send(input, init)

    const body = new NodeFormData()
    for (const [name, value] of init.body) {
      if (typeof value === "string") {
        body.append(name, value)
      } else {
        const content = new Blob([await value.arrayBuffer()], {
          type: value.type,
        })
        body.append(name, content as never, value.name)
      }
    }
    return send(input, { ...init, body })
  }
}

// jsdom has no layout, so it leaves these out. Tests that need a size use
// `stubWidth`.
if (typeof window !== "undefined") {
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  Object.assign(window, {
    ResizeObserver: NoopObserver,
    IntersectionObserver: NoopObserver,
    scrollTo: () => {},
  })
}
