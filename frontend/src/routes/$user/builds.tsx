import { createFileRoute } from "@tanstack/react-router"
import UserBuildListPage from "../../components/pages/UserBuildListPage"
import { getUserBuilds } from "../../utils/user-builds"

export const Route = createFileRoute("/$user/builds")({
  loader: async ({ params }) => {
    try {
      return await getUserBuilds(params.user, 1)
    } catch (err) {
      console.error(err)
      return { builds: [], totalCount: 0, hasMore: false }
    }
  },
  head: ({ params }) => ({
    meta: [{ title: `Factorio Builds | ${params.user}` }],
  }),
  component: UserBuildsRoute,
})

function UserBuildsRoute() {
  const { user } = Route.useParams()
  const { builds, totalCount, hasMore } = Route.useLoaderData()
  return (
    <UserBuildListPage
      // another user starts with their first page again
      key={user}
      user={user}
      builds={builds}
      totalCount={totalCount}
      hasMore={hasMore}
    />
  )
}
