import { useQuery } from "@tanstack/react-query"
import { IBuildWithoutString, IFullPayload } from "../../../types/models"
import { http } from "../../../utils/http"

interface IPayloadStateInitial {
  loading: false
  error: false
  data: undefined
}

interface IPayloadStateSuccess {
  loading: false
  error: false
  data: IFullPayload
}

interface IPayloadStateError {
  loading: false
  error: true
  data: undefined
}

interface IPayloadStateLoading {
  loading: true
  error: false
  data: undefined
}

export type TPayload =
  | IPayloadStateInitial
  | IPayloadStateSuccess
  | IPayloadStateError
  | IPayloadStateLoading

export function payloadQuery(hash: string) {
  return {
    queryKey: ["payload", hash] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const res = await http.get<IFullPayload>(`/payloads/${hash}`, {
        params: { include_children: true, include_encoded: false },
        signal,
      })
      return res.data
    },
  }
}

function usePayload(build: IBuildWithoutString): TPayload {
  const query = useQuery(payloadQuery(build.latest_version.hash))

  if (query.isError) {
    return { loading: false, error: true, data: undefined }
  }
  if (query.isPending) {
    return { loading: true, error: false, data: undefined }
  }
  return { loading: false, error: false, data: query.data }
}

export default usePayload
