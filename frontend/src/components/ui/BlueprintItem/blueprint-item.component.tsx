import React, { useCallback, useEffect, useRef, useState } from "react"
import { useToggle } from "react-use"
import { usePress } from "@react-aria/interactions"
import cx from "classnames"
import Link from "../../../lib/Link"
import useImage from "../../../hooks/useImage"
import Caret from "../../../icons/caret"
import Editor from "../../../icons/editor"
import Raw from "../../../icons/raw"
import { IBlueprintPayload, IFullPayload } from "../../../types/models"
import { countEntities, isBook } from "../../../utils/build"
import { getSmallRendering } from "../../../utils/image"
import { useLoadBlueprintString } from "../../pages/BuildPage/useBlueprintString"
import { useBlueprintItemExplorer } from "../BlueprintItemExplorer/blueprint-item-explorer.provider"
import BlueprintRequiredItems from "../BlueprintRequiredItems"
import BuildIcon from "../BuildIcon"
import Button from "../Button"
import { CopyStringToClipboard } from "../ButtonClipboard/button-clipboard.component"
import RichText from "../RichText"
import Spinner from "../Spinner"
import Stacker from "../Stacker"
import * as S from "./blueprint-item.styles"

interface IBaseBlueprintItemProps {
  hash: IFullPayload["hash"]
  depth: number
  isBook: boolean
  title: IFullPayload["label"]
  icons: IFullPayload["icons"]
  description: IFullPayload["description"]
  image: IFullPayload["_links"]["rendering"]
}

interface IBlueprintItemPropsBook extends IBaseBlueprintItemProps {
  isBook: true
  nodes: IFullPayload[]
  children?: React.ReactNode
}

interface IBlueprintItemPropsBlueprint extends IBaseBlueprintItemProps {
  isBook: false
  entities: IBlueprintPayload["entities"]
  tiles: IBlueprintPayload["tiles"]
  children?: React.ReactNode
  raw?: IFullPayload["_links"]["raw"]
}

type IBlueprintItemProps =
  | IBlueprintItemPropsBook
  | IBlueprintItemPropsBlueprint

// A book can have hundreds of rows, and selecting a render changes two of them.
const BlueprintItemView = React.memo(function BlueprintItemView({
  explorerType,
  isHighlighted,
  onSelect,
  ...props
}: IBlueprintItemProps & {
  explorerType: "readOnly" | "selectable"
  isHighlighted: boolean
  onSelect?: (e: React.MouseEvent, hash: string) => void
}): JSX.Element {
  const [expanded, setExpanded] = useState(false)
  // Unlike `expanded`, stays true after collapsing, to keep the loaded image.
  const [wasExpanded, setWasExpanded] = useState(false)
  const [zoomedImage, toggleZoomedImage] = useToggle(false)
  // Also stays true, to keep the large image once it is loaded.
  const [wasZoomed, setWasZoomed] = useState(false)
  const smallImage = props.image
    ? getSmallRendering(props.image.href)
    : undefined
  const { loaded: imageIsLoaded, error: imageFailed } = useImage(
    wasExpanded ? smallImage : undefined
  )
  const { loaded: largeImageIsLoaded } = useImage(
    wasZoomed ? props.image?.href : undefined
  )
  const loadString = useLoadBlueprintString(props.hash)
  const { pressProps } = usePress({
    onPress: () => {
      toggleZoomedImage()
      setWasZoomed(true)
    },
  })

  const title = props.title || "[unnamed]"

  const expand = useCallback(() => {
    setExpanded((prevExpanded) => !prevExpanded)
    setWasExpanded(true)
  }, [expanded])

  const isExpandable = props.isBook || props.description || props.image

  const renderEntities = (
    entities: IBlueprintPayload["entities"],
    tiles: IBlueprintPayload["tiles"]
  ) => {
    const entitiesData = {
      count: countEntities(entities),
      name: "entity|entities",
    }
    const tilesData = {
      count: countEntities(tiles),
      name: "tile|tiles",
    }

    if (!entitiesData.count && !tilesData.count) {
      return null
    }

    return `Contains ${[entitiesData, tilesData]
      .filter((d) => d.count)
      .map((d) => {
        const [single, plural] = d.name.split("|")
        const singleOrPlural = d.count === 1 ? single : plural
        return `${d.count} ${singleOrPlural}`
      })
      .join(" & ")}`
  }

  const renderImage = () => {
    if (!props.image) {
      return null
    }

    return (
      <S.ImageWrapper>
        {imageIsLoaded ? (
          <img
            {...pressProps}
            className={cx({ "is-zoomed": zoomedImage })}
            src={largeImageIsLoaded ? props.image.href : smallImage}
            alt=""
            width={200}
          />
        ) : (
          <S.SpinnerWrapper>
            {imageFailed ? "No image" : <Spinner />}
          </S.SpinnerWrapper>
        )}
      </S.ImageWrapper>
    )
  }

  return (
    <S.BlueprintItemWrapper
      css={{
        marginLeft: `${props.depth > 0 ? 40 : 0}px`,
      }}
      className={cx({
        "is-expanded": expanded,
        "is-highlighted": isHighlighted,
      })}
    >
      <S.BlueprintItemInner>
        <S.Content>
          <S.Title orientation="horizontal" gutter={8}>
            {props.icons.length > 0 && <BuildIcon icons={props.icons} />}
            <Stacker orientation="vertical" gutter={4}>
              <RichText input={title} />
              {props.isBook ? (
                <S.Meta>Contains {props.nodes.length} blueprints</S.Meta>
              ) : (
                <S.Meta>{renderEntities(props.entities, props.tiles)}</S.Meta>
              )}
            </Stacker>
            {isExpandable && (
              <S.Expand type="button" onClick={expand}>
                expand <Caret inverted={expanded} />
              </S.Expand>
            )}
          </S.Title>
          {expanded && (props.image || props.description) && (
            <>
              {!props.isBook &&
                explorerType === "readOnly" &&
                props.raw && (
                  <S.Buttons gutter={8} orientation="horizontal">
                    {!props.isBook && props.raw && (
                      <Link href={props.raw.href} passHref>
                        <Button as="a" variant="default" size="small">
                          <Raw />
                          Raw
                        </Button>
                      </Link>
                    )}
                    {!props.isBook && props.raw && (
                      <Link
                        href={`https://fbe.teoxoy.com/?source=${props.raw.href}`}
                        passHref
                      >
                        <Button as="a" variant="default" size="small">
                          <Editor />
                          View in editor
                        </Button>
                      </Link>
                    )}
                    {!props.isBook && props.raw && (
                      <CopyStringToClipboard
                        toCopy={loadString}
                        variant="cta"
                        size="small"
                      />
                    )}
                  </S.Buttons>
                )}
              {props.image && zoomedImage && (
                <S.ZoomedImage>{renderImage()}</S.ZoomedImage>
              )}
              <S.Info>
                {props.image && !zoomedImage && renderImage()}
                <S.InnerContent orientation="vertical" gutter={16}>
                  {props.description && (
                    <S.Description>
                      {props.description.split("\n").map((text) => (
                        <>
                          {text}
                          <br />
                        </>
                      ))}
                    </S.Description>
                  )}
                  {!props.isBook && (props.entities || props.tiles) && (
                    <S.RequiredItems>
                      <S.Subtitle>Required items</S.Subtitle>
                      <BlueprintRequiredItems
                        entities={props.entities}
                        tiles={props.tiles}
                      />
                    </S.RequiredItems>
                  )}
                  {!props.isBook && explorerType === "selectable" && (
                    <S.SelectRenderButton
                      variant="alt"
                      type="button"
                      onClick={(e) => onSelect?.(e, props.hash)}
                    >
                      Select render
                    </S.SelectRenderButton>
                  )}
                </S.InnerContent>
              </S.Info>
            </>
          )}
        </S.Content>
      </S.BlueprintItemInner>
      {props.isBook && expanded && (
        <S.Expanded>
          {props.nodes &&
            props.nodes.map((node) => {
              if (isBook(node)) {
                return (
                  <BlueprintItem
                    key={node.hash}
                    hash={node.hash}
                    depth={props.depth + 1}
                    isBook={true}
                    title={node.label}
                    icons={node.icons}
                    description={node.description}
                    image={node._links.rendering}
                    nodes={node.children}
                  />
                )
              }

              return (
                <BlueprintItem
                  key={node.hash}
                  hash={node.hash}
                  depth={props.depth + 1}
                  isBook={false}
                  title={node.label}
                  icons={node.icons}
                  description={node.description}
                  image={node._links.rendering}
                  raw={node._links.raw}
                  entities={node.entities}
                  tiles={node.tiles}
                />
              )
            })}
        </S.Expanded>
      )}
    </S.BlueprintItemWrapper>
  )
})

function BlueprintItem(props: IBlueprintItemProps): JSX.Element {
  const explorer = useBlueprintItemExplorer()
  const selectable = explorer.type === "selectable" ? explorer : undefined
  // the form passes a new callback on each render, which would undo the memo
  const latest = useRef(selectable?.onSelect)
  useEffect(() => {
    latest.current = selectable?.onSelect
  })
  const onSelect = useCallback(
    (e: React.MouseEvent, hash: string) => latest.current?.(e, hash),
    []
  )

  return (
    <BlueprintItemView
      {...props}
      explorerType={explorer.type}
      isHighlighted={!props.isBook && selectable?.selectedHash === props.hash}
      onSelect={onSelect}
    />
  )
}

export default BlueprintItem
