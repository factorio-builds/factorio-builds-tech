import { useState } from "react"
import { screen } from "@testing-library/react"
import { blueprintPayload, bookPayload } from "../../../test/fixtures"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { stubImage } from "../../../test/stubImage"
import BlueprintItemExplorer from "../BlueprintItemExplorer"

describe("selecting a render", () => {
  it("highlights only the last one selected, in nested books too", async () => {
    stubImage()
    const items = [
      blueprintPayload({ hash: "first", label: "First" }),
      bookPayload([blueprintPayload({ hash: "nested", label: "Nested" })]),
    ]
    const history: string[][] = []
    function Form() {
      const [selected, setSelected] = useState<string[]>([])
      return (
        <BlueprintItemExplorer
          type="selectable"
          selectedHash={selected.at(-1) ?? null}
          onSelect={(_, hash) => {
            history.push([...selected, hash])
            setSelected([...selected, hash])
          }}
        >
          {items}
        </BlueprintItemExplorer>
      )
    }
    const { user, container } = await renderWithProviders(<Form />)
    const highlighted = () =>
      [...container.querySelectorAll(".is-highlighted")].map(
        (row) => row.textContent
      )
    for (const row of [0, 1, 2]) {
      await user.click(screen.getAllByRole("button", { name: "expand" })[row])
    }
    const [first, nested] = screen.getAllByRole("button", {
      name: "Select render",
    })

    await user.click(first)
    expect(highlighted()).toEqual([expect.stringContaining("First")])

    await user.click(nested)
    expect(highlighted()).toEqual([expect.stringContaining("Nested")])
    // the callback of the last render is used, not that of the first one
    expect(history).toEqual([["first"], ["first", "nested"]])
  })
})
