import { setupServer } from "msw/node"
import { publicRuntimeConfig } from "../utils/config"

// No default handlers: a request that a test did not declare fails that test.
export const server = setupServer()

export const api = (path: string): string =>
  `${publicRuntimeConfig.apiUrl}${path}`
