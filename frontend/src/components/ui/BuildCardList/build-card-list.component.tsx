import * as React from "react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import isEqual from "lodash/isEqual"
import {
  distributeToAnyColumnCount,
  useDistributeToColumn,
} from "../../../hooks/useDistributeToColumn"
import { ESortDirection, ESortType } from "../../../types"
import { IThinBuild } from "../../../types/models"
import BuildCard from "../BuildCard"
import BuildListLookupStats from "../BuildListLookupStats"
import BuildListSort from "../BuildListSort"
import * as S from "./build-card-list.styles"

interface IBuildCardListProps {
  items: IThinBuild[]
  count: number
  totalCount: number
  sort: {
    type: ESortType
    direction: ESortDirection
  }
  // fewer means less HTML, when the list is known to be narrow
  maxPrerenderedCols?: number
}

// extra wiggle room to account for card information
const EXTRA_HEIGHT_PER_CARD = 100
const PRERENDERED_ROWS = 3
// in a single column, the ones that can be on the screen when the page opens
const FIRST_ROWS = 2
// For a cover that never answers. Long enough for a slow connection: at 1.6 Mbps
// the first covers take 2 to 4 seconds from here
const FIRST_COVERS_TIMEOUT = 8_000

const getDataCols = (colCounts?: number[]) => colCounts?.join(" ")

const getColCount = (width: number) =>
  width === 0
    ? 0
    : Math.max(
        Math.floor((width + S.COL_GUTTER) / (S.CARD_WIDTH + S.COL_GUTTER)),
        1
      )

// the last measured width, for when the visitor comes back to the list
let lastWidth: number | null = null

const noUpdates = () => () => {}
// true on the server, and while React takes over the server's HTML
const useIsHydrating = () =>
  useSyncExternalStore(
    noUpdates,
    () => false,
    () => true
  )

const BuildCardList: React.FC<IBuildCardListProps> = ({
  items,
  count,
  totalCount,
  sort,
  maxPrerenderedCols = S.MAX_PRERENDERED_COLS,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const isHydrating = useIsHydrating()
  // null until measured: on the server, and until the first effect. When the
  // visitor comes back, all cards have to be there from the start, or the page
  // is too short to restore the scroll position
  const [width, setWidth] = useState(isHydrating ? null : lastWidth)
  const [height, setHeight] = useState(0)
  const [tabOrder, setTabOrder] = useState<string[]>([])
  // The browser loads the covers below the screen at the same time as the ones
  // on it. In a single column, they wait for those
  const [hasFirstCovers, setHasFirstCovers] = useState(!isHydrating)

  // not a layout effect: the first cards are there already, so showing all of
  // them can wait until React has made the page usable
  useEffect(() => {
    const element = ref.current as HTMLDivElement
    const update = (rect: DOMRectReadOnly) => {
      // 0 when the list is in the layout that isn't shown
      if (rect.width > 0) lastWidth = rect.width
      setWidth(rect.width)
      setHeight(rect.height)
    }

    update(element.getBoundingClientRect())
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect))
    observer.observe(element)

    return () => observer.disconnect()
  }, [])

  const colCount = getColCount(width ?? 0)
  const measuredColumns = useDistributeToColumn(
    items,
    colCount,
    width ?? 0,
    S.COL_GUTTER,
    EXTRA_HEIGHT_PER_CARD
  )
  const columns: { item: IThinBuild; colCounts?: number[] }[][] =
    width === null
      ? distributeToAnyColumnCount(
          items,
          maxPrerenderedCols,
          PRERENDERED_ROWS,
          S.CARD_WIDTH,
          S.COL_GUTTER,
          EXTRA_HEIGHT_PER_CARD
        )
      : measuredColumns.map((column) => column.map((item) => ({ item })))

  useEffect(() => {
    if (width === null || hasFirstCovers) return

    const showAll = () => setHasFirstCovers(true)
    if (colCount !== 1) return showAll()

    const element = ref.current as HTMLDivElement
    const check = () => {
      const covers = element.querySelectorAll<HTMLImageElement>("img[srcset]")
      if (Array.from(covers).every((img) => img.complete && img.currentSrc)) {
        showAll()
      }
    }

    check()
    // neither event bubbles
    element.addEventListener("load", check, true)
    element.addEventListener("error", check, true)
    window.addEventListener("scroll", showAll)
    const timer = window.setTimeout(showAll, FIRST_COVERS_TIMEOUT)

    return () => {
      element.removeEventListener("load", check, true)
      element.removeEventListener("error", check, true)
      window.removeEventListener("scroll", showAll)
      window.clearTimeout(timer)
    }
  }, [width, hasFirstCovers])

  useEffect(() => {
    if (width === null) return

    const slugs = Array.from(
      (ref.current as HTMLDivElement).querySelectorAll("[data-slug]")
    )
      .map((card) => ({
        slug: card.getAttribute("data-slug") as string,
        top: card.getBoundingClientRect().top,
      }))
      .sort((a, b) => a.top - b.top)
      .map(({ slug }) => slug)

    setTabOrder((prev) => (isEqual(prev, slugs) ? prev : slugs))
  }, [items, width, height])

  return (
    <S.BuildCardListWrapper>
      <S.Header>
        <BuildListLookupStats count={count} totalCount={totalCount} />
        <BuildListSort sort={sort} />
      </S.Header>
      <S.Columns
        ref={ref}
        style={
          {
            "--cols": colCount,
            "--gutter": `${S.COL_GUTTER}px`,
          } as React.CSSProperties
        }
      >
        {columns.map((column, i) => (
          <S.Column key={i} data-cols={getDataCols(column[0]?.colCounts)}>
            {column.map(({ item, colCounts }, row) => {
              const slug = `${item.owner.username}/${item.slug}`

              return (
                <S.Item key={slug} data-cols={getDataCols(colCounts)}>
                  <BuildCard
                    tabIndex={tabOrder.indexOf(slug) + 1}
                    data-slug={slug}
                    title={item.title}
                    categories={item.tags}
                    icons={item.icons}
                    // TODO: fill isBook once reimplemented
                    isBook={false}
                    image={item._links.cover}
                    // on a slow connection, images would delay the scripts
                    areImagesDeferred={
                      colCounts !== undefined ||
                      (colCount === 1 && !hasFirstCovers && row >= FIRST_ROWS)
                    }
                    link={slug}
                  />
                </S.Item>
              )
            })}
          </S.Column>
        ))}
      </S.Columns>
    </S.BuildCardListWrapper>
  )
}

export default BuildCardList
