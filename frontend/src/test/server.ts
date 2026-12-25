import { http, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import type { IFullPayload } from "../types/models"
import { publicRuntimeConfig } from "../utils/config"

// No default handlers: a request that a test did not declare fails that test.
export const server = setupServer()

export const api = (path: string): string =>
  `${publicRuntimeConfig.apiUrl}${path}`

export function servePayload(payload: IFullPayload): void {
  server.use(
    http.get(api(`/payloads/${payload.hash}`), () =>
      HttpResponse.json(payload)
    ),
    http.get(api("/payloads/:hash/raw"), ({ params }) =>
      HttpResponse.text(`string of ${params.hash}`)
    )
  )
}
