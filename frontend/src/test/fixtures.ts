import pako from "pako"
import {
  IBlueprintPayload,
  IBookPayload,
  IFullBuild,
  IStoreUser,
  IThinBuild,
} from "../types/models"
import { IStoreState } from "../redux/store"
import { IBlueprint, IBlueprintBook, IBlueprintEntity } from "../types"
import { api } from "./server"

export const alice: IStoreUser = {
  id: "1",
  username: "alice",
  accessToken: "token-of-alice",
}

export const loggedIn: Partial<IStoreState> = { auth: { user: alice } }

export function encode(content: unknown): string {
  const bytes = pako.deflate(JSON.stringify(content))
  return `0${btoa(String.fromCharCode(...bytes))}`
}

export function blueprint(
  entities: Array<string | Partial<IBlueprintEntity>> = [],
  overrides: Partial<IBlueprint> = {}
): IBlueprint {
  return {
    item: "blueprint",
    label: "Solar field",
    version: 1,
    entities: entities.map((entity, index) => ({
      entity_number: index + 1,
      name: "",
      position: { x: index, y: 0 },
      ...(typeof entity === "string" ? { name: entity } : entity),
    })),
    ...overrides,
  }
}

export function book(
  blueprints: IBlueprint[],
  overrides: Partial<IBlueprintBook> = {}
): IBlueprintBook {
  return {
    item: "blueprint-book",
    label: "Power book",
    version: 1,
    blueprints: blueprints.map((bp, index) => ({ blueprint: bp, index })),
    ...overrides,
  }
}

export function blueprintPayload(
  overrides: Partial<IBlueprintPayload> = {}
): IBlueprintPayload {
  const hash = overrides.hash ?? "hash-of-blueprint"
  return {
    type: "blueprint",
    hash,
    game_version: "1.1.0.0",
    encoded: encode({ blueprint: blueprint(["solar-panel", "accumulator"]) }),
    icons: [],
    label: "Solar field",
    description: null,
    entities: { "solar-panel": 180, accumulator: 151 },
    tiles: {},
    _links: {
      self: { href: api(`/payloads/${hash}`) },
      raw: { href: api(`/payloads/${hash}/raw`) },
      rendering: { href: api(`/images/renderings/${hash}`) },
    },
    ...overrides,
  }
}

export function bookPayload(
  children: IBookPayload["children"],
  overrides: Partial<IBookPayload> = {}
): IBookPayload {
  const hash = overrides.hash ?? "hash-of-book"
  return {
    type: "blueprint-book",
    hash,
    game_version: "1.1.0.0",
    encoded: encode({ blueprint_book: book([blueprint()]) }),
    icons: [],
    label: "Power book",
    description: null,
    children,
    _links: {
      self: { href: api(`/payloads/${hash}`) },
      raw: { href: api(`/payloads/${hash}/raw`) },
    },
    ...overrides,
  }
}

export function thinBuild(overrides: Partial<IThinBuild> = {}): IThinBuild {
  const slug = overrides.slug ?? "solar-field"
  const self = api(`/builds/alice/${slug}`)
  return {
    slug,
    title: "Solar field",
    description: "",
    created_at: "2021-01-01T12:00:00Z",
    updated_at: "2021-01-02T12:00:00Z",
    icons: [],
    owner: { username: "alice" },
    latest_game_version: "1.1.0.0",
    latest_type: "blueprint",
    tags: ["/power/solar"],
    _links: {
      self: { href: self },
      cover: {
        href: api(`/images/covers/${slug}`),
        width: 300,
        height: 200,
        size: 1000,
      },
      versions: { href: `${self}/versions` },
      followers: { href: `${self}/followers`, count: 3 },
    },
    ...overrides,
  }
}

export function fullBuild(
  payload: IFullBuild["latest_version"]["payload"] = blueprintPayload(),
  overrides: Partial<IFullBuild> = {}
): IFullBuild {
  return {
    ...thinBuild(),
    latest_type: payload.type,
    description: "Perfect **ratio**.",
    owner: {
      username: "alice",
      display_name: "Alice",
      registered_at: "2020-01-01T00:00:00Z",
    },
    latest_version: {
      id: "id-of-version",
      hash: payload.hash,
      type: payload.type,
      created_at: "2021-01-01T12:00:00Z",
      payload,
      _links: { payload: { href: api(`/payloads/${payload.hash}`) } },
    },
    ...overrides,
  }
}
