interface IParsedRichTextNodeItem {
  type: "item"
  value: string
}

interface IParsedRichTextNodeText {
  type: "text"
  value: string
}

interface IParsedRichTextNodeColor {
  type: "color"
  value: string
  children: IParsedRichTextNode[]
}

export type IParsedRichTextNode =
  | IParsedRichTextNodeItem
  | IParsedRichTextNodeText
  | IParsedRichTextNodeColor

function mergeText(nodes: IParsedRichTextNode[]): IParsedRichTextNode[] {
  const result: IParsedRichTextNode[] = []
  for (const node of nodes) {
    const last = result[result.length - 1]
    if (node.type === "text" && last?.type === "text") {
      result[result.length - 1] = {
        type: "text",
        value: last.value + node.value,
      }
    } else {
      result.push(node)
    }
  }
  return result
}

const ITEM = /\[item=([a-z0-9-]+)\]/y
const COLOR_OPEN = "[color="
const COLOR_CLOSE = "[/color]"

/**
 * Parses the tags of a title or label. A `[` that doesn't belong to a complete
 * tag is text, like a `[color=red]` that is never closed (issue #603).
 *
 * Reads the input once and keeps the open color tags on a stack. Trying a tag
 * first and going back when it isn't closed would double the work with every
 * unclosed tag.
 *
 * @returns null when a `[/color]` closes nothing
 */
export function parseRichText(input: string): IParsedRichTextNode[] | null {
  const root: IParsedRichTextNode[] = []
  const openColors: { value: string; children: IParsedRichTextNode[] }[] = []
  const lastBracket = input.lastIndexOf("]")
  let nodes = root
  let position = 0

  while (position < input.length) {
    if (input[position] !== "[") {
      const next = input.indexOf("[", position)
      const end = next === -1 ? input.length : next
      nodes.push({ type: "text", value: input.slice(position, end) })
      position = end
      continue
    }

    if (input.startsWith(COLOR_CLOSE, position)) {
      const color = openColors.pop()
      if (!color) return null

      nodes = openColors[openColors.length - 1]?.children ?? root
      nodes.push({
        type: "color",
        value: color.value,
        children: mergeText(color.children),
      })
      position += COLOR_CLOSE.length
      continue
    }

    const valueStart = position + COLOR_OPEN.length
    if (input.startsWith(COLOR_OPEN, position) && valueStart < lastBracket) {
      const valueEnd = input.indexOf("]", valueStart)
      const value = input.slice(valueStart, valueEnd)
      // `[color=a[/color]` is a broken tag, and closes the one around it
      if (value && !`${value}]`.endsWith(COLOR_CLOSE)) {
        openColors.push({ value, children: [] })
        nodes = openColors[openColors.length - 1].children
        position = valueEnd + 1
        continue
      }
    }

    ITEM.lastIndex = position
    const item = ITEM.exec(input)
    nodes.push(
      item ? { type: "item", value: item[1] } : { type: "text", value: "[" }
    )
    position += item ? item[0].length : 1
  }

  // whatever is still open was not a tag
  const rest = openColors.flatMap(({ value, children }) => [
    ...parseUnclosedColor(value),
    ...children,
  ])
  return mergeText([...root, ...rest])
}

// the value can end with an item, like in `[color=[item=rail]`
function parseUnclosedColor(value: string): IParsedRichTextNode[] {
  const text = `${COLOR_OPEN}${value}]`
  const item = /\[item=([a-z0-9-]+)\]$/.exec(text)
  if (!item) return [{ type: "text", value: text }]

  return [
    { type: "text", value: text.slice(0, item.index) },
    { type: "item", value: item[1] },
  ]
}
