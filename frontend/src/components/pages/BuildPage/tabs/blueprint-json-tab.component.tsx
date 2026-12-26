import React from "react"
import ClientOnly from "../../../../lib/ClientOnly"
import { decodeBlueprint } from "../../../../utils/blueprint"
import * as S from "../build-page.styles"
import { TTabComponent } from "../tabs.component"
import Tab from "./tab.component"

const LINES_PER_BLOCK = 500

interface IBlock {
  text: string
  lineCount: number
}

function splitIntoBlocks(text: string): IBlock[] {
  const lines = text.split("\n")
  const blocks: IBlock[] = []
  for (let i = 0; i < lines.length; i += LINES_PER_BLOCK) {
    const block = lines.slice(i, i + LINES_PER_BLOCK)
    blocks.push({ text: block.join("\n"), lineCount: block.length })
  }
  return blocks
}

const selectAll = (element: HTMLElement) =>
  window.getSelection()?.selectAllChildren(element)

/**
 * A large book has hundreds of thousands of lines. A textarea lays all of them
 * out, which takes seconds. The browser skips the blocks that aren't visible.
 */
const BlueprintJson = ({ encoded }: { encoded: string }): JSX.Element => {
  const json = React.useMemo(
    () => JSON.stringify(decodeBlueprint(encoded), null, 1),
    [encoded]
  )
  const blocks = React.useMemo(() => splitIntoBlocks(json), [json])

  return (
    <S.BlueprintJson
      role="textbox"
      aria-label="Blueprint JSON"
      aria-multiline
      aria-readonly
      tabIndex={0}
      onClick={(e) => selectAll(e.currentTarget)}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "a") {
          e.preventDefault()
          selectAll(e.currentTarget)
        }
      }}
      onCopy={(e) => {
        // exact, and faster than letting the browser collect all blocks
        const selection = window.getSelection()
        const { firstChild, lastChild } = e.currentTarget
        if (
          firstChild &&
          lastChild &&
          selection?.containsNode(firstChild) &&
          selection.containsNode(lastChild)
        ) {
          e.preventDefault()
          e.clipboardData.setData("text/plain", json)
        }
      }}
    >
      {blocks.map(({ text, lineCount }, i) => (
        <S.BlueprintJsonBlock
          key={i}
          style={{ "--lines": lineCount } as React.CSSProperties}
        >
          {text}
        </S.BlueprintJsonBlock>
      ))}
    </S.BlueprintJson>
  )
}

const BlueprintJsonTab: TTabComponent = (props) => {
  // The JSON can be ten times the size of the string: keep it out of the HTML.
  return (
    <Tab {...props} lazy>
      <ClientOnly fallback="loading...">
        <BlueprintJson encoded={props.build.latest_version.payload.encoded} />
      </ClientOnly>
    </Tab>
  )
}

export default BlueprintJsonTab
