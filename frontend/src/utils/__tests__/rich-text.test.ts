// @vitest-environment node
import { parseRichText } from "../rich-text"

describe("rich text util", () => {
  it("parses text", () => {
    expect(parseRichText("hi")).toEqual([{ type: "text", value: "hi" }])
  })

  it("parses multiple words as one text node", () => {
    expect(parseRichText("bonjour hi")).toEqual([{ type: "text", value: "bonjour hi" }])
  })

  it("parses text + item", () => {
    expect(parseRichText("hi[item=rail]")).toEqual([
      { type: "text", value: "hi" },
      { type: "item", value: "rail" },
    ])
  })

  it("parses item + text", () => {
    expect(parseRichText("[item=rail]hi")).toEqual([
      { type: "item", value: "rail" },
      { type: "text", value: "hi" },
    ])
  })

  it("parses text + color", () => {
    expect(parseRichText("hi[color=red]content[/color]")).toEqual([
      { type: "text", value: "hi" },
      {
        type: "color",
        value: "red",
        children: [{ type: "text", value: "content" }],
      },
    ])
  })

  it("treats a dangling color tag as plain text (issue #603)", () => {
    expect(
      parseRichText("[item=rail] My blueprint [color=red]")
    ).toEqual([
      { type: "item", value: "rail" },
      { type: "text", value: " My blueprint [color=red]" },
    ])
  })

  it("puts tags inside a color tag", () => {
    expect(
      parseRichText("[color=red]a[item=rail][color=blue]b[/color][/color]")
    ).toEqual([
      {
        type: "color",
        value: "red",
        children: [
          { type: "text", value: "a" },
          { type: "item", value: "rail" },
          {
            type: "color",
            value: "blue",
            children: [{ type: "text", value: "b" }],
          },
        ],
      },
    ])
  })

  it("gives a closing tag to the last open one", () => {
    expect(parseRichText("[color=red]a[color=blue]b[/color]c")).toEqual([
      { type: "text", value: "[color=red]a" },
      {
        type: "color",
        value: "blue",
        children: [{ type: "text", value: "b" }],
      },
      { type: "text", value: "c" },
    ])
  })

  it.each(["[", "[]", "[color=]", "[color=red", "[item=]", "[item=Rail]"])(
    "treats %j as plain text",
    (text) => {
      expect(parseRichText(text)).toEqual([{ type: "text", value: text }])
    }
  )

  it("finds the item in an unclosed color tag", () => {
    expect(parseRichText("[color=[item=rail]")).toEqual([
      { type: "text", value: "[color=" },
      { type: "item", value: "rail" },
    ])
  })

  it("rejects a closing tag without an opening one", () => {
    expect(parseRichText("a[/color]")).toBeNull()
  })

  it("reads thousands of unclosed tags at once", () => {
    const text = "[color=red]".repeat(5000)
    expect(parseRichText(text)).toEqual([{ type: "text", value: text }])
  })
})
