import { fetchNewerToken } from "./auth"
import { publicRuntimeConfig } from "./config"
import type { IProblemDetails } from "../types/models"

export interface HttpResponse<T> {
  data: T
  status: number
}

export class HttpError<T = IProblemDetails> extends Error {
  readonly response: { status: number; data: T | undefined }

  constructor(status: number, data: T | undefined, message?: string) {
    super(message ?? `Request failed with status ${status}`)
    this.name = "HttpError"
    this.response = { status, data }
  }
}

export interface HttpRequestOptions {
  params?: Record<string, unknown>
  data?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  accessToken?: string
}

// If the API never answers, fetch() on the server gives up after 5 minutes, and
// the visitor sees nothing until then.
const SERVER_TIMEOUT_MS = 20_000

function withServerTimeout(signal?: AbortSignal): AbortSignal | undefined {
  if (typeof window !== "undefined") return signal
  const timeout = AbortSignal.timeout(SERVER_TIMEOUT_MS)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"

function buildUrl(path: string, params?: Record<string, unknown>): string {
  const base = publicRuntimeConfig.apiUrl.replace(/\/$/, "")
  const url = path.startsWith("http") ? path : `${base}${path}`
  if (!params) return url
  const searchParams = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null) {
        searchParams.append(name, String(item))
      }
    }
  }
  const search = searchParams.toString()
  return search ? `${url}?${search}` : url
}

async function request<T>(
  method: Method,
  path: string,
  opts: HttpRequestOptions = {}
): Promise<HttpResponse<T>> {
  const headers: Record<string, string> = { ...opts.headers }
  let body: BodyInit | undefined

  if (opts.data instanceof FormData) {
    body = opts.data
  } else if (opts.data !== undefined) {
    body = JSON.stringify(opts.data)
    if (!headers["content-type"] && !headers["Content-Type"]) {
      headers["content-type"] = "application/json"
    }
  }

  if (opts.accessToken) {
    headers.Authorization = `Bearer ${opts.accessToken}`
  }

  const send = () =>
    fetch(buildUrl(path, opts.params), {
      method,
      headers,
      body,
      signal: withServerTimeout(opts.signal),
    })

  let res = await send()

  if (res.status === 401 && opts.accessToken) {
    const newerToken = await fetchNewerToken(opts.accessToken)
    if (newerToken) {
      headers.Authorization = `Bearer ${newerToken}`
      res = await send()
    }
  }

  let data: unknown
  if (res.status !== 204 && res.status !== 205) {
    const contentType = res.headers.get("content-type") ?? ""
    if (contentType.includes("application/json")) {
      data = await res.json().catch(() => undefined)
    } else {
      const text = await res.text()
      data = text || undefined
    }
  }

  if (!res.ok) {
    throw new HttpError(res.status, data as IProblemDetails | undefined)
  }

  return { data: data as T, status: res.status }
}

export const http = {
  get: <T>(path: string, opts?: HttpRequestOptions) =>
    request<T>("GET", path, opts),
  post: <T>(path: string, opts?: HttpRequestOptions) =>
    request<T>("POST", path, opts),
  put: <T>(path: string, opts?: HttpRequestOptions) =>
    request<T>("PUT", path, opts),
  patch: <T>(path: string, opts?: HttpRequestOptions) =>
    request<T>("PATCH", path, opts),
  delete: <T>(path: string, opts?: HttpRequestOptions) =>
    request<T>("DELETE", path, opts),
}
