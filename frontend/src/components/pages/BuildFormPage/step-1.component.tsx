import React, { useEffect, useMemo, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { FormikProps } from "formik"
import { useAppSelector } from "../../../redux/store"
import {
  IDecodedBlueprintBookData,
  IDecodedBlueprintData,
} from "../../../types"
import { ICreatePayloadResult, IFullPayload } from "../../../types/models"
import { http } from "../../../utils/http"
import {
  decodeBlueprint,
  isBlueprintItem,
  isBook,
  isPublishable,
  isValidBlueprint,
} from "../../../utils/blueprint"
import { tagsFromHeuristics } from "../../../utils/blueprint-heuristics"
import FormError from "../../form/FormError"
import { loadMarkdownEditor } from "../../form/FormikInput"
import Input from "../../form/Input"
import InputWrapper from "../../form/InputWrapper"
import Button from "../../ui/Button"
import RichText from "../../ui/RichText"
import Stacker from "../../ui/Stacker"
import { IFormValues } from "./build-form-page.d"
import * as S from "./build-form-page.styles"

interface IBlueprintData {
  label: string
  isBook: boolean
  blueprintCount: number
  entityCount: number
}

interface IStepStateValidSingle {
  isValid: true
  isBook: false
  data: IBlueprintData
  json: IDecodedBlueprintData
  tags: string[]
}

interface IStepStateValidBook {
  isValid: true
  isBook: true
  data: IBlueprintData
  tags: string[]
  json: IDecodedBlueprintBookData
}

interface IStepStateInvalid {
  isValid: false
  reason?: string
}

type TStepState =
  | IStepStateValidSingle
  | IStepStateValidBook
  | IStepStateInvalid

interface IStep1Props {
  formikProps: FormikProps<IFormValues>
  goToNextStep: (payload: IFullPayload) => void
}

const Step1: React.FC<IStep1Props> = (props) => {
  const [encoded, setEncoded] = useState("")
  const accessToken = useAppSelector((s) => s.auth?.user?.accessToken)
  const createPayloadMutation = useMutation<
    ICreatePayloadResult,
    Error,
    { encoded: string }
  >({
    // fail while offline, instead of silently waiting for a connection
    networkMode: "always",
    mutationFn: async (data) => {
      const res = await http.put<ICreatePayloadResult>("/payloads", {
        data,
        accessToken,
      })
      return res.data
    },
  })
  const error = createPayloadMutation.error ?? undefined

  const stepState: TStepState = useMemo(() => {
    const isValid = isValidBlueprint(encoded)

    if (!isValid) {
      return {
        isValid: false,
      }
    }

    const json = decodeBlueprint(encoded)

    if (!isPublishable(json)) {
      return {
        isValid: false,
        reason:
          "Only blueprints and blueprint books can be published, not planners.",
      }
    }

    if (isBook(json)) {
      return {
        isValid: true,
        isBook: true,
        json,
        data: getBlueprintData(json),
        tags: tagsFromHeuristics(json.blueprint_book),
      }
    } else {
      return {
        isValid: true,
        isBook: false,
        json,
        data: getBlueprintData(json),
        tags: tagsFromHeuristics(json.blueprint),
      }
    }
  }, [encoded])

  useEffect(() => {
    if (stepState.isValid) {
      // The next step shows it. If this fails, it is loaded again there.
      loadMarkdownEditor().catch(() => {})
    }
  }, [stepState.isValid])

  async function preFillForm(): Promise<void> {
    if (!stepState.isValid) {
      return
    }

    const data = await createPayloadMutation
      .mutateAsync({ encoded })
      .catch((err) => {
        // TODO: handle error
        console.error(err)
        return undefined
      })

    if (!data) {
      return
    }

    const bp = stepState.isBook
      ? stepState.json.blueprint_book
      : stepState.json.blueprint

    const { values, setValues } = props.formikProps
    // in one call: each setFieldValue would validate against outdated values
    setValues({
      ...values,
      isBook: stepState.isBook,
      title: bp.label,
      // TODO: set validity/availability of slug
      slug: data.extracted_slug.slug,
      description: bp.description || "",
      hash: data.payload.hash,
      tags: stepState.tags,
      version: { ...values.version, icons: data.payload.icons },
      cover: stepState.isBook
        ? values.cover
        : { ...values.cover, type: "hash", hash: data.payload.hash },
    })

    props.goToNextStep(data.payload)
  }

  function handleOnChange(e: React.ChangeEvent<HTMLTextAreaElement>): void {
    setEncoded(e.target.value)
  }

  function handleOnKeyPress(e: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === "Enter" && stepState.isValid) {
      preFillForm()
    }
  }

  function getBlueprintData(
    json: IDecodedBlueprintData | IDecodedBlueprintBookData
  ): IBlueprintData {
    if (isBook(json)) {
      const book = json.blueprint_book
      return {
        label: book.label,
        isBook: true,
        blueprintCount: book.blueprints.length,
        entityCount: book.blueprints.reduce((acc, curr) => {
          if (!isBlueprintItem(curr)) {
            return acc
          }
          if (!curr.blueprint.entities) {
            return acc
          }
          return acc + curr.blueprint.entities.length
        }, 0),
      }
    } else {
      const bp = json.blueprint
      return {
        label: bp.label,
        isBook: false,
        blueprintCount: 1,
        entityCount: bp.entities?.length || 0,
      }
    }
  }

  return (
    <S.Content>
      <Stacker>
        <p>
          Get started with a blueprint string, we will parse your blueprint to
          extract the relevant metadata as best as we can!
        </p>

        <InputWrapper uid="encoded">
          <Input.Textarea
            id="encoded"
            value={encoded}
            rows={5}
            spellCheck={false}
            onChange={handleOnChange}
            onKeyPress={handleOnKeyPress}
          ></Input.Textarea>
        </InputWrapper>

        {stepState.isValid && (
          <>
            {/* prettier-ignore */}
            <p>
              {stepState.data.label && <>Blueprint with a name of <b><RichText input={stepState.data.label} /></b>, </>}
              {!stepState.data.label && <>Unnamed blueprint, </>}
              totalling <b>{stepState.data.entityCount}</b> entities.<br />
              {stepState.data.isBook && <>Found a <b>blueprint book</b>, with <b>{stepState.data.blueprintCount}</b> blueprints.</>}
              {!stepState.data.isBook && <>Found a <b>single blueprint</b>.</>}
              {/*Assuming category of ABC, game state of DEF with ZZ% confidence.*/}
            </p>

            <p>You’ll get to adjust everything on the next screen.</p>
          </>
        )}

        {!stepState.isValid && stepState.reason && (
          <p role="alert">{stepState.reason}</p>
        )}

        {error && <FormError error={error} />}

        <S.ButtonsStack gutter={24} orientation="horizontal">
          <Button
            variant="success"
            type="button"
            disabled={!stepState.isValid}
            onClick={preFillForm}
          >
            Continue
          </Button>
        </S.ButtonsStack>
      </Stacker>
    </S.Content>
  )
}

export default Step1
