import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { http } from "../../../utils/http"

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

/** The blueprint string for a component that shows it. */
export function useBlueprintString(hash: string): {
  encoded?: string
  error: boolean
} {
  const query = useQuery(stringQuery(hash))
  return { encoded: query.data, error: query.isError }
}

/** Loads the blueprint string when it's asked for. */
export function useLoadBlueprintString(
  hash: string
): () => string | Promise<string> {
  const queryClient = useQueryClient()

  return useCallback(() => {
    const query = stringQuery(hash)
    return (
      queryClient.getQueryData<string>(query.queryKey) ??
      queryClient.fetchQuery(query)
    )
  }, [hash, queryClient])
}
