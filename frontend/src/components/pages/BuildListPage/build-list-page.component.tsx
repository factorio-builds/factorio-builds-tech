import { useBuildsSearch } from "../../../hooks/useBuildsSearch"
import { useAppSelector } from "../../../redux/store"
import BuildCardList, { MAX_PRERENDERED_COLS } from "../../ui/BuildCardList"
import Button from "../../ui/Button"
import FilterList from "../../ui/FilterList"
import LayoutSidebar from "../../ui/LayoutSidebar"
import Links from "../../ui/Links"
import Search from "../../ui/Search"
import Stacker from "../../ui/Stacker"
import * as S from "./build-list-page.styles"

function BuildListPage(): JSX.Element {
  const sort = useAppSelector((store) => store.filters.sort)
  const { data, isError, isPaused, isPlaceholderData, refetch } =
    useBuildsSearch()
  const isOutdated = !data || isPlaceholderData

  return (
    <LayoutSidebar
      sidebar={
        <Stacker gutter={32}>
          <Search />
          <FilterList />
          <Links orientation="vertical" />
        </Stacker>
      }
    >
      {(isSmallScreen) => (
        <>
          {isError && !data && (
            <S.Notice role="alert">
              <p>The builds could not be loaded.</p>
              <Button onClick={() => void refetch()}>Try again</Button>
            </S.Notice>
          )}
          {isPaused && isOutdated && (
            <S.Notice role="alert">
              <p>You are offline. The builds load once you are connected again.</p>
            </S.Notice>
          )}
          {!data && !isError && !isPaused && (
            <S.Notice role="status">Loading builds...</S.Notice>
          )}
          {data && (
            <S.Results aria-busy={isPlaceholderData}>
              <BuildCardList
                items={data.builds}
                count={data.current_count}
                totalCount={data.total_count}
                sort={sort}
                maxPrerenderedCols={isSmallScreen ? 2 : MAX_PRERENDERED_COLS}
              />
            </S.Results>
          )}
        </>
      )}
    </LayoutSidebar>
  )
}

export default BuildListPage
