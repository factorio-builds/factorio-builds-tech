import { createFileRoute } from "@tanstack/react-router"
import BuildFormPage from "../../../components/pages/BuildFormPage"
import LayoutDefault from "../../../components/ui/LayoutDefault"
import type { IEditableBuild, IFullBuild } from "../../../types/models"
import { http } from "../../../utils/http"

export const Route = createFileRoute("/$user/$slug/edit")({
  loader: async ({ params }) => {
    const { user, slug } = params
    try {
      const res = await http.get<IFullBuild>(`/builds/${user}/${slug}`, {
        params: { include_encoded: false },
      })
      if (!res.data) throw new Error("Build not found")
      // The form loads the blueprint itself, so keep it out of the HTML.
      const { payload: _payload, ...latest_version } = res.data.latest_version
      const build: IEditableBuild = { ...res.data, latest_version }
      return { build, errors: undefined }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error"
      return { build: undefined, errors: message }
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.build
          ? `Factorio Builds | Edit ${loaderData.build.title}`
          : "Factorio Builds | Error",
      },
    ],
  }),
  component: BuildEditRoute,
})

function BuildEditRoute() {
  const { build, errors } = Route.useLoaderData()

  if (errors || !build) {
    return (
      <LayoutDefault title="Error">
        <p>
          <span style={{ color: "red" }}>Error:</span> {errors}
        </p>
      </LayoutDefault>
    )
  }

  return <BuildFormPage type="EDIT" build={build} />
}
