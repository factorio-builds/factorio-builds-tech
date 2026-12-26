// @vitest-environment node
import { fullBuild } from "../../../test/fixtures"
import { createInitialValues } from "../BuildFormPage/build-form-page.helpers"
import { validationSchema } from "../BuildFormPage/validation"

const valid = {
  __operation: "CREATE",
  isBook: false,
  title: "Solar field",
  slug: "solar-field",
  description: "",
  tags: ["/power/solar"],
  cover: { file: null, hash: "abc", crop: null },
}

async function errors(changes: object): Promise<string[]> {
  return validationSchema
    .validate({ ...valid, ...changes }, { abortEarly: false })
    .then(
      () => [],
      (err) => err.errors
    )
}

const file = (size: number, type = "image/png") => {
  const result = new File(["x"], "cover", { type })
  Object.defineProperty(result, "size", { value: size })
  return result
}

describe("build form validation", () => {
  it.each([
    ["a complete build", {}, []],
    ["a short title", { title: "x" }, ["Too Short!"]],
    ["a long title", { title: "x".repeat(129) }, ["Too Long!"]],
    ["a long description", { description: "x".repeat(20000) }, []],
    [
      "a too long description",
      { description: "x".repeat(20001) },
      ["Too Long! The limit is 20000 characters"],
    ],
    [
      "a description that is too long with its line breaks",
      { description: "x\n".repeat(6667) },
      ["Too Long! The limit is 20000 characters"],
    ],
    ["a short slug", { slug: "ab" }, ["Too Short!"]],
    [
      "a reserved slug",
      { slug: "admin" },
      ["A slug cannot use a reserved keyword"],
    ],
    ["no tags", { tags: [] }, ["At least one tag must be selected"]],
    [
      "a book without a cover",
      { isBook: true, cover: { file: null, hash: null } },
      ["cover.file is required", "cover.hash is required"],
    ],
    [
      "a book with an uploaded cover",
      { isBook: true, cover: { file: file(1), hash: null } },
      [],
    ],
    [
      "a book that is edited without changing the cover",
      { __operation: "EDIT", isBook: true, cover: { file: null, hash: null } },
      [],
    ],
    [
      "a large file",
      { cover: { file: file(10 * 1000 * 1024), hash: null } },
      ["File too large"],
    ],
    [
      "a file that is not an image",
      { cover: { file: file(1, "text/html"), hash: null } },
      ["Unsupported Format"],
    ],
  ])("checks %s", async (_, changes, expected) => {
    expect((await errors(changes)).sort()).toEqual(expected)
  })

  it("rejects a slug with spaces", async () => {
    expect(await errors({ slug: "solar field!" })).toHaveLength(1)
  })
})

describe("createInitialValues", () => {
  it("starts empty for a new build", () => {
    expect(createInitialValues()).toMatchObject({
      __operation: "CREATE",
      title: "",
      tags: [],
    })
  })

  it("copies an existing build", () => {
    expect(
      createInitialValues(fullBuild(undefined, { description: null }))
    ).toMatchObject({
      __operation: "EDIT",
      isBook: false,
      title: "Solar field",
      slug: "solar-field",
      description: "",
      tags: ["/power/solar"],
      hash: "hash-of-blueprint",
    })
  })
})
