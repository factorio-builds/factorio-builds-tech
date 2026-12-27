import asFormData from "json-form-data"
import {
  ICreateBuildRequest,
  ICreateVersionRequest,
  IEditBuildRequest,
  IEditableBuild,
} from "../../../types/models"
import { HttpError } from "../../../utils/http"
import { IFormValues, IValidFormValues } from "./build-form-page.d"

const baseInitialValues: IFormValues = {
  __operation: "CREATE",
  isBook: undefined,
  hash: "",
  title: "",
  slug: "",
  description: "",
  tags: [],
  cover: {
    type: "file",
    file: null,
    url: null,
    hash: null,
    crop: null,
  },
}

export const createInitialValues = (build?: IEditableBuild): IFormValues => {
  if (!build) {
    return baseInitialValues
  }

  return {
    __operation: "EDIT",
    isBook: build.latest_version.type === "blueprint-book",
    hash: build.latest_version.hash,
    title: build.title,
    slug: build.slug,
    description: build.description || "",
    tags: build.tags,
    cover: {
      // the current cover, which is kept unless another image is picked
      type: "file",
      crop: null,
      file: null,
      url: build._links.cover?.href || null,
      hash:
        build.latest_version.type === "blueprint"
          ? build.latest_version.hash
          : null,
    },
  }
}

const toFormDataInner = (
  request: ICreateBuildRequest | ICreateVersionRequest | IEditBuildRequest
): FormData => {
  // todo: not sure about the `ValidJSON` type. seems wrong to me...
  // `any` cast fixes the type error
  const formData = asFormData(request as any)

  // todo: not sure why the backend doesn't pick up the [file]
  // it works with all other fields. maybe a dotnet bug?
  if (formData.get("cover[file]")) {
    formData.append("cover.file", formData.get("cover[file]") as any)
    formData.delete("cover[file]")
  }

  // this is necessary for the version field to not get stripped with an empty array
  if (
    !formData.get("version[icons][0][type]") ||
    !formData.get("version[icons][0][name]")
  ) {
    formData.append("version[icons]", JSON.stringify([]))
  }

  return formData
}

const getCover = (cover: IValidFormValues["cover"]) => {
  if (cover.type === "file") {
    return {
      file: cover.file,
      crop: cover.crop,
    }
  }

  return {
    hash: cover.hash,
    crop: cover.crop,
  }
}

export const toFormData = (formValues: IValidFormValues): FormData => {
  const request: ICreateBuildRequest = {
    slug: formValues.slug,
    hash: formValues.hash,
    title: formValues.title,
    description: formValues.description,
    tags: formValues.tags,
    cover: getCover(formValues.cover),
    version: {
      icons: formValues.version?.icons || [],
    },
  }

  return toFormDataInner(request)
}

export const toPatchFormData = (formValues: IValidFormValues): FormData => {
  const { cover } = formValues
  const isCoverUnchanged = cover.type === "file" && !cover.file

  const request: IEditBuildRequest = {
    title: formValues.title,
    description: formValues.description,
    tags: formValues.tags,
    cover: isCoverUnchanged ? undefined : getCover(cover),
  }

  return toFormDataInner(request)
}

interface ISavedBuild {
  owner_id: string
  owner_slug: string
  slug: string
}

/** The build that already has this blueprint, if that's why the API refused it. */
export const toSavedBuild = (error: HttpError): ISavedBuild | undefined => {
  const { status, data } = error.response
  const problem = data as { type?: string; details?: ISavedBuild } | undefined
  return status === 409 && problem?.type === "DuplicateHash"
    ? problem.details
    : undefined
}
