import { useEffect, useRef, useState } from "react"
import uniqBy from "lodash/uniqBy"
import { IThinBuild } from "../../../types/models"
import { getUserBuilds } from "../../../utils/user-builds"
import BuildList from "../../ui/BuildList"
import Button from "../../ui/Button"
import Container from "../../ui/Container"
import LayoutDefault from "../../ui/LayoutDefault"
import * as S from "./user-build-list-page.styles"

export interface IUserBuildListPageProps {
  user: string
  // the first page
  builds: IThinBuild[]
  // of all pages
  totalCount: number
  hasMore: boolean
}

function UserBuildListPage(props: IUserBuildListPageProps): JSX.Element {
  const [rest, setRest] = useState<IThinBuild[]>([])
  const [nextPage, setNextPage] = useState(props.hasMore ? 2 : null)
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle")
  const controller = useRef<AbortController>()

  useEffect(() => () => controller.current?.abort(), [])

  // all of them, because the list is sorted in the browser: with a part of
  // them, the first row isn't the first build
  const loadAll = async () => {
    const { signal } = (controller.current = new AbortController())
    setStatus("loading")
    try {
      for (let page = nextPage; page !== null;) {
        const { builds, hasMore } = await getUserBuilds(
          props.user,
          page,
          signal
        )
        page = hasMore ? page + 1 : null
        setRest((prev) => [...prev, ...builds])
        setNextPage(page)
      }
      setStatus("idle")
    } catch (err) {
      if (signal.aborted) return
      console.error(err)
      setStatus("error")
    }
  }

  // a build that was added in the meantime moves the others to a later page
  const builds = uniqBy([...props.builds, ...rest], "slug")

  return (
    <LayoutDefault>
      <Container size="medium" direction="column">
        <BuildList
          items={builds}
          // a build can be added or deleted before the last page is loaded
          totalCount={nextPage === null ? builds.length : props.totalCount}
        />
        {nextPage !== null && (
          <S.More>
            {status === "error" && (
              <p role="alert">The other builds could not be loaded.</p>
            )}
            <Button
              disabled={status === "loading"}
              onClick={() => void loadAll()}
            >
              {status === "loading"
                ? "Loading builds..."
                : status === "error"
                  ? "Try again"
                  : "Show all builds"}
            </Button>
          </S.More>
        )}
      </Container>
    </LayoutDefault>
  )
}

export default UserBuildListPage
