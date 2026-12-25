import { components } from "./generated-api"

type schemas = components["schemas"]

export type IThinBuild = schemas["ThinBuildModel"]
export type IFullBuild = schemas["FullBuildModel"]
/** A build without its blueprint, which can be hundreds of kilobytes. */
export type IEditableBuild = Omit<IFullBuild, "latest_version"> & {
  latest_version: Omit<IFullBuild["latest_version"], "payload">
}
export type IThinUser = schemas["ThinUserModel"]
export type IUser = schemas["FullUserModel"]
export type IBlueprintPayload = schemas["BlueprintPayloadModel"]
export type IBookPayload = schemas["BookPayloadModel"]
export type IFullPayload = IBlueprintPayload | IBookPayload
export type WithoutString<T> = T extends unknown ? Omit<T, "encoded"> : never
export type IPayloadWithoutString = WithoutString<IFullPayload>
/** A build whose blueprint string, which can be megabytes, loads separately. */
export type IBuildWithoutString = Omit<IFullBuild, "latest_version"> & {
  latest_version: Omit<IFullBuild["latest_version"], "payload"> & {
    payload: IPayloadWithoutString
  }
}
export type IIcon = schemas["GameIcon"]

export type ICreateBuildRequest = schemas["CreateBuildRequest"]
export type ICreateVersionRequest = schemas["CreateVersionRequest"]
export type IEditBuildRequest = schemas["EditBuildRequest"]

export type ICreatePayloadResult = schemas["CreatePayloadResult"]
export type IFollowerCount = schemas["FollowerCountModel"]
export type IProblemDetails = schemas["ProblemDetails"]

export interface IStoreUser {
  id: string
  username: string
  accessToken: string
}
