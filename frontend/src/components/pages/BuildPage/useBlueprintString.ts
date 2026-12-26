import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { IBuildWithoutString } from "../../../types/models"
import { http } from "../../../utils/http"
import { payloadQuery, TPayload } from "./usePayload"

function stringQuery(hash: string) {
  return {
    queryKey: ["payload-string", hash] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const res = await http.get<string>(`/payloads/${hash}/raw`, { signal })
      return res.data
    },
    // the hash is made from the string
    staleTime: Infinity,
  }
}

// The payload has the string too. The payload of a book also has its blueprints,
// so while that loads, the string on its own is there sooner.
const waitsForPayload = (build: IBuildWithoutString) =>
  build.latest_version.type === "blueprint"

/** The blueprint string for a component that shows it. */
export function useBlueprintString(
  build: IBuildWithoutString,
  payload: TPayload
): { encoded?: string; error: boolean } {
  const query = useQuery({
    ...stringQuery(build.latest_version.hash),
    enabled: !payload.data && !(payload.loading && waitsForPayload(build)),
  })
  const encoded = payload.data?.encoded ?? query.data
  return { encoded, error: !encoded && query.isError }
}

/** Loads the blueprint string when it's asked for. */
export function useLoadBlueprintString(
  build: IBuildWithoutString,
  payload: TPayload
): () => string | Promise<string> {
  const queryClient = useQueryClient()
  const encoded = payload.data?.encoded

  return useCallback(() => {
    if (encoded) return encoded
    const { hash } = build.latest_version
    const load = () => queryClient.fetchQuery(stringQuery(hash))
    if (waitsForPayload(build)) {
      return queryClient
        .ensureQueryData(payloadQuery(hash))
        .then((loaded) => loaded.encoded, load)
    }
    // On a slow connection both would take twice as long, so the payload starts
    // again after the string.
    const { queryKey } = payloadQuery(hash)
    return queryClient
      .cancelQueries({ queryKey })
      .then(load)
      .finally(() => void queryClient.invalidateQueries({ queryKey }))
  }, [build, encoded, queryClient])
}
