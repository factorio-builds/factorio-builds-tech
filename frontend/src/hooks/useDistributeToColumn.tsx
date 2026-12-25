import { IThinBuild } from "../types/models"

function calcRatio(width: number, height: number): number {
  const ratio = height / width

  if (isNaN(ratio)) {
    return 1
  }

  return ratio
}

function columnHeight(
  items: IThinBuild[],
  colWidth: number,
  gutter: number,
  extraHeightPerCard: number
): number {
  const gutterHeight = Math.max(items.length - 1, 0) * gutter
  const itemsTotalHeight = items.reduce((acc, item) => {
    const width = item._links.cover.width
    const height = item._links.cover.height + extraHeightPerCard
    return acc + calcRatio(width, height) * colWidth
  }, 0)

  return itemsTotalHeight + gutterHeight
}

function getShortestColumn(
  columns: IThinBuild[][],
  colWidth: number,
  gutter: number,
  extraHeightPerCard: number
) {
  const currColumnsHeight = columns.map((column) =>
    columnHeight(column, colWidth, gutter, extraHeightPerCard)
  )
  const min = Math.min(...currColumnsHeight)
  const shortestColumnIndex = currColumnsHeight.indexOf(min)

  return columns[shortestColumnIndex]
}

function distributeToColumn(
  items: IThinBuild[],
  colCount: number,
  containerWidth: number,
  gutter: number,
  extraHeightPerCard: number
): IThinBuild[][] {
  if (colCount === 0) {
    return []
  }

  const colWidth =
    containerWidth / colCount - (gutter * (colCount - 1)) / colCount

  const columns = Array.from({ length: colCount }, () => [] as IThinBuild[])

  // TODO: memoize
  items.forEach((item) => {
    const shortestColumn = getShortestColumn(
      columns,
      colWidth,
      gutter,
      extraHeightPerCard
    )

    shortestColumn.push(item)
  })

  return columns
}

export function useDistributeToColumn(
  ...args: Parameters<typeof distributeToColumn>
): IThinBuild[][] {
  return distributeToColumn(...args)
}

export interface IPrerenderedItem {
  item: IThinBuild
  // the column counts with which this item is in this column
  colCounts: number[]
}

/**
 * The first rows of the list for every column count up to `maxColCount`, for
 * when the width isn't known. An item is repeated in each column it can be in,
 * CSS shows the one that fits.
 */
export function distributeToAnyColumnCount(
  items: IThinBuild[],
  maxColCount: number,
  rows: number,
  colWidth: number,
  gutter: number,
  extraHeightPerCard: number
): IPrerenderedItem[][] {
  const columns = Array.from(
    { length: maxColCount },
    () => new Map<IThinBuild, number[]>()
  )

  for (let colCount = 1; colCount <= maxColCount; colCount++) {
    distributeToColumn(
      items.slice(0, colCount * rows),
      colCount,
      colCount * (colWidth + gutter) - gutter,
      gutter,
      extraHeightPerCard
    ).forEach((column, i) => {
      column.forEach((item) => {
        columns[i].set(item, [...(columns[i].get(item) ?? []), colCount])
      })
    })
  }

  return columns
    .filter((column) => column.size > 0)
    .map((column) =>
      items
        .filter((item) => column.has(item))
        .map((item) => ({ item, colCounts: column.get(item) as number[] }))
    )
}
