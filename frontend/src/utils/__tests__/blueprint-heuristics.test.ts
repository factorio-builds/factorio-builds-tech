// @vitest-environment node
import { blueprint, book } from "../../test/fixtures"
import { IDecodedBlueprintData } from "../../types"
import { decodeBlueprint } from "../blueprint"
import { tagsFromHeuristics, withMarkedInputs } from "../blueprint-heuristics"
import {
  highThroughputTrainStationMock,
  markedInputModulesPurpleScienceMock,
  robotsSpeedModulesFactoryMock,
} from "./testdata/blueprintMocks"

const decode = (encoded: string) =>
  (decodeBlueprint(encoded) as IDecodedBlueprintData).blueprint

describe("tagsFromHeuristics", () => {
  it.each([
    ["transport-belt", "/belt/transport belt (yellow)", "/state/early game"],
    ["fast-transport-belt", "/belt/fast transport belt (red)", "/state/mid game"],
    [
      "express-transport-belt",
      "/belt/express transport belt (blue)",
      "/state/late game",
    ],
  ])("tags the belt and the game stage of %s", (entity, belt, stage) => {
    expect(tagsFromHeuristics(blueprint([entity]))).toEqual([belt, stage])
  })

  it("uses the latest stage that an entity belongs to", () => {
    const tags = tagsFromHeuristics(
      blueprint(["steam-engine", "pumpjack", "beacon", "rocket-silo"])
    )

    expect(tags.filter((tag) => tag.startsWith("/state/"))).toEqual([
      "/state/end game (megabase)",
    ])
  })

  it.each([
    ["steam", ["steam-engine", "boiler"]],
    ["nuclear", ["nuclear-reactor"]],
    ["solar", ["solar-panel", "accumulator"]],
  ])("tags %s power", (name, entities) => {
    expect(tagsFromHeuristics(blueprint(entities))).toContain(`/power/${name}`)
  })

  it("does not tag a base that merely contains solar panels as solar", () => {
    const tags = tagsFromHeuristics(blueprint(["solar-panel", "inserter"]))

    expect(tags).not.toContain("/power/solar")
  })

  it("tags kovarex enrichment by the recipe of the centrifuge", () => {
    const kovarex = { name: "centrifuge", recipe: "kovarex-enrichment-process" }
    const other = { name: "centrifuge", recipe: "uranium-processing" }

    expect(tagsFromHeuristics(blueprint([kovarex]))).toContain(
      "/power/kovarex enrichment"
    )
    expect(tagsFromHeuristics(blueprint([other]))).toEqual([])
  })

  it("has no tags for a blueprint without entities", () => {
    expect(tagsFromHeuristics(blueprint([], { entities: undefined }))).toEqual(
      []
    )
  })

  it("combines the tags of the blueprints in a book, once each", () => {
    const tags = tagsFromHeuristics(
      book([
        blueprint(["transport-belt"]),
        blueprint(["transport-belt", "train-stop"]),
      ])
    )

    expect(tags).toEqual([
      "/belt/transport belt (yellow)",
      "/state/early game",
      "/train/track",
    ])
  })

  it("ignores the planners in a book", () => {
    const withPlanner = book([], {
      blueprints: [{ index: 0, deconstruction_planner: {} as never }],
    })

    expect(tagsFromHeuristics(withPlanner)).toEqual([])
  })

  it("tags real blueprints", () => {
    expect(
      tagsFromHeuristics(decode(highThroughputTrainStationMock))
    ).toContain("/train/track")
    expect(
      tagsFromHeuristics(decode(robotsSpeedModulesFactoryMock))
    ).toContain("/meta/beaconized")
  })
})

describe("withMarkedInputs", () => {
  it("finds a constant combinator that shows an item", () => {
    const marked = decode(markedInputModulesPurpleScienceMock)

    expect(withMarkedInputs(marked).value).toBe(true)
  })

  it("is false for other blueprints", () => {
    expect(withMarkedInputs(blueprint(["inserter"])).value).toBe(false)
    expect(
      withMarkedInputs(blueprint([], { entities: undefined })).value
    ).toBe(false)
  })
})
