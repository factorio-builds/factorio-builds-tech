import * as React from "react"
import { useState } from "react"
import Link from "../../../lib/Link"
import { useRouter } from "../../../lib/router"
import Caret from "../../../icons/caret"
import { IThinBuild } from "../../../types/models"
import Avatar from "../Avatar"
import BuildImage from "../BuildImage"
import LocalDate from "../LocalDate"
import Stacker from "../Stacker"
import TimeSince from "../TimeSince"
import Tooltip from "../Tooltip"
import * as S from "./build-list.styles"

interface IBuildListProps {
  items: IThinBuild[]
  // more than the items when only a part of them is loaded
  totalCount: number
}

type TSortKey = "title" | "created_at" | "updated_at"
type TSortDirection = "asc" | "desc"

const BuildList: React.FC<IBuildListProps> = ({ items, totalCount }) => {
  const router = useRouter()

  const [sortBy, setSortBy] = useState<{
    key: TSortKey
    direction: TSortDirection
  }>({ key: "title", direction: "desc" })

  const toggleSort = (key: TSortKey) => {
    setSortBy((prevSort) => {
      if (prevSort.key === key) {
        return {
          key,
          direction: prevSort.direction === "asc" ? "desc" : "asc",
        }
      }

      return {
        key,
        direction: "desc",
      }
    })
  }

  return (
    <S.BuildListWrapper>
      <Stacker gutter={4}>
        <S.Title orientation="horizontal" gutter={8}>
          <span>Builds by </span>
          <Avatar username={router.query.user as string} size="large" />
          <b>{router.query.user}</b>
        </S.Title>

        <S.Subtitle>
          <b>{totalCount}</b> builds
          {totalCount > items.length && ` (${items.length} shown)`}
        </S.Subtitle>
      </Stacker>

      {items.length ? (
        <S.Table>
          <thead>
            <tr>
              <th></th>
              <th>
                <S.Sort onClick={() => toggleSort("title")}>
                  {sortBy.key === "title" && (
                    <Caret inverted={sortBy.direction === "asc"} />
                  )}
                  Build title
                </S.Sort>
              </th>
              <th>
                <S.Sort onClick={() => toggleSort("created_at")}>
                  {sortBy.key === "created_at" && (
                    <Caret inverted={sortBy.direction === "asc"} />
                  )}
                  Created at
                </S.Sort>
              </th>
              <th>
                <S.Sort onClick={() => toggleSort("updated_at")}>
                  {sortBy.key === "updated_at" && (
                    <Caret inverted={sortBy.direction === "asc"} />
                  )}
                  Updated at
                </S.Sort>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...items]
              .sort((a, b) => {
                if (sortBy.direction === "desc") {
                  return a[sortBy.key].localeCompare(b[sortBy.key])
                }
                return b[sortBy.key].localeCompare(a[sortBy.key])
              })
              .map((item) => (
                <tr key={item.slug}>
                  <td style={{ width: "1px" }}>
                    <S.Cover>
                      <BuildImage
                        image={{
                          ...item._links.cover,
                          width: 64,
                          height: 64,
                        }}
                        sizes="64px"
                      />
                    </S.Cover>
                  </td>
                  <td>
                    <Link href={`/${router.query.user}/${item.slug}`}>
                      {item.title}
                    </Link>
                  </td>
                  <td style={{ width: "1px" }}>
                    <Tooltip content={<TimeSince date={item.created_at} />}>
                      <b>
                        <LocalDate date={item.created_at} />
                      </b>
                    </Tooltip>
                  </td>
                  <td style={{ width: "1px" }}>
                    <Tooltip content={<TimeSince date={item.updated_at} />}>
                      <b>
                        <LocalDate date={item.updated_at} />
                      </b>
                    </Tooltip>
                  </td>
                </tr>
              ))}
          </tbody>
        </S.Table>
      ) : (
        "No builds"
      )}
    </S.BuildListWrapper>
  )
}

export default BuildList
