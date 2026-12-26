import type { components } from "../types/generated-api"
import type { IThinBuild } from "../types/models"
import { http } from "./http"

export async function getUserBuilds(
  user: string,
  page: number,
  signal?: AbortSignal
): Promise<{ builds: IThinBuild[]; totalCount: number; hasMore: boolean }> {
  const res = await http.get<{
    builds: IThinBuild[]
    total_count: number
    _links?: components["schemas"]["BuildsLinks"]
  }>(`/users/${user}/builds`, {
    // by creation date, because that never changes: an update between two
    // requests would move a build to a page that is loaded already
    params: { page, sort_field: "created" },
    signal,
  })
  // only whether there is a next page: the link itself leads to the builds of
  // all users
  return {
    builds: res.data.builds,
    totalCount: res.data.total_count,
    hasMore: Boolean(res.data._links?.next),
  }
}
