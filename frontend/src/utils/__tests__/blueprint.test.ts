// @vitest-environment node
import { IDecodedBlueprintData } from "../../types"
import {
  decodeBlueprint,
  getCountPerItem,
  isBook,
  tryDecodeBlueprint,
} from "../blueprint"
import {
  yellowBeltBlueprintMock,
  redBeltBlueprintMock,
  beltBookMock,
  robotsSpeedModulesFactoryMock,
} from "./testdata/blueprintMocks"

describe("blueprint utils", () => {
  it("returns true if it is a book", () => {
    const decodedBook = decodeBlueprint(beltBookMock)
    expect(isBook(decodedBook)).toEqual(true)
  })

  it("returns false if not a book", () => {
    const decodedYellowBeltBP = decodeBlueprint(yellowBeltBlueprintMock)
    const decodedRedBeltBP = decodeBlueprint(redBeltBlueprintMock)
    expect(isBook(decodedYellowBeltBP)).toEqual(false)
    expect(isBook(decodedRedBeltBP)).toEqual(false)
  })

  it.each([yellowBeltBlueprintMock, redBeltBlueprintMock, beltBookMock])(
    "returns the decoded blueprint of a valid string",
    (encoded) => {
      expect(tryDecodeBlueprint(encoded)).toEqual(decodeBlueprint(encoded))
    }
  )

  it("returns undefined for an invalid string", () => {
    expect(tryDecodeBlueprint(beltBookMock.slice(1))).toBeUndefined()
    expect(tryDecodeBlueprint("asdf")).toBeUndefined()
  })

  it("returns count of items", () => {
    const decodedRobotsSpeedModulesFactory = decodeBlueprint(
      robotsSpeedModulesFactoryMock
    ) as IDecodedBlueprintData
    expect(getCountPerItem(decodedRobotsSpeedModulesFactory.blueprint)).toEqual(
      {
        "assembling-machine-3": 18,
        beacon: 25,
        "fast-inserter": 36,
        "logistic-chest-buffer": 16,
        "logistic-chest-requester": 18,
        "steel-chest": 2,
        substation: 4,
      }
    )
  })
})
