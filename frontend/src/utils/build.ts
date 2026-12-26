import {
  IBlueprintPayload,
  IBookPayload,
  IFullPayload,
  IPayloadWithoutString,
  WithoutString,
} from "../types/models"

export function isBook(payload: IFullPayload): payload is IBookPayload
export function isBook(
  payload: IPayloadWithoutString
): payload is WithoutString<IBookPayload>
export function isBook(payload: Pick<IFullPayload, "type">): boolean {
  return payload.type === "blueprint-book"
}

export function countEntities(
  entities?: IBlueprintPayload["entities"] | IBlueprintPayload["tiles"]
): number {
  if (!entities) {
    return 0
  }

  return Object.keys(entities).reduce((acc, curr) => {
    return acc + entities[curr]
  }, 0)
}
