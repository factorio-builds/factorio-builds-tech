import Link from "../../../lib/Link"
import { IThinBuild } from "../../../types/models"
import BuildIcon from "../BuildIcon"
import BuildImage from "../BuildImage"
import RichText from "../RichText"
import * as S from "./build-card.styles"

interface IBuildCardProps {
  title: IThinBuild["title"]
  icons: IThinBuild["icons"]
  isBook: boolean
  categories: IThinBuild["tags"]
  image: IThinBuild["_links"]["cover"]
  link: string
  tabIndex: number
  areImagesDeferred?: boolean
}

// where the list has a single column, a card is as wide as the page allows
const IMAGE_SIZES = [
  "(max-width: 675px) calc(100vw - 60px)",
  "(min-width: 768px) and (max-width: 995px) calc(100vw - 400px)",
  "400px",
].join(", ")

function BuildCard({
  title,
  icons,
  isBook,
  categories = [],
  image,
  link,
  tabIndex,
  areImagesDeferred,
  ...restProps
}: IBuildCardProps): JSX.Element {
  return (
    <Link href={link} tabIndex={tabIndex}>
      <S.BuildCardWrapper {...restProps}>
        <S.ImageWrapper>
          <BuildImage
            image={image}
            sizes={IMAGE_SIZES}
            isDeferred={areImagesDeferred}
          />
        </S.ImageWrapper>
        <S.Content>
          <S.Title orientation="horizontal" gutter={8}>
            {icons.length > 0 && (
              <BuildIcon icons={icons} isDeferred={areImagesDeferred} />
            )}
            <RichText
              input={title}
              prefix={
                isBook ? (
                  <img src="/img/blueprint-book.png" alt="" />
                ) : undefined
              }
            />
          </S.Title>
          <S.Categories orientation="horizontal" gutter={8}>
            {categories.map((category) => {
              return <S.Category key={category}>{category}</S.Category>
            })}
          </S.Categories>
        </S.Content>
      </S.BuildCardWrapper>
    </Link>
  )
}

export default BuildCard
