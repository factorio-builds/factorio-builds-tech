import React from "react"
import { FieldProps, useField } from "formik"
import dynamic from "../../../lib/dynamic"
import Input from "../Input"

export const loadMarkdownEditor = () => import("../MarkdownEditor")

const DynamicMarkdownEditor = dynamic(loadMarkdownEditor, { ssr: false })

interface IFormikInputProps extends FieldProps {
  id: string
  type: "text" | "textarea" | "markdown"
  spellCheck?: boolean
  readOnly?: boolean
  onKeyPress?: (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void
  prefix?: JSX.Element
}

const FormikInput: React.FC<IFormikInputProps> = ({
  id,
  type,
  ...restProps
}) => {
  const [field] = useField(restProps.field.name)
  // The change validates already. Validating here again would use the old value.
  const touch = () => restProps.form.setFieldTouched(field.name, true, false)

  if (type === "textarea") {
    return (
      <Input.Textarea
        id={id}
        name={field.name}
        onChange={(e) => {
          field.onChange(e)
          touch()
        }}
        onKeyPress={restProps.onKeyPress}
        value={field.value}
        spellCheck={restProps.spellCheck}
        readOnly={restProps.readOnly}
      />
    )
  }

  if (type === "markdown") {
    return (
      <DynamicMarkdownEditor
        id={id}
        name={field.name}
        value={field.value}
        onChange={(value) => {
          restProps.form.setFieldValue(field.name, value)
          touch()
        }}
      />
    )
  }

  return (
    <Input.Text
      id={id}
      name={field.name}
      onChange={(e) => {
        field.onChange(e)
        touch()
      }}
      onKeyPress={restProps.onKeyPress}
      value={field.value}
      spellCheck={restProps.spellCheck}
      readOnly={restProps.readOnly}
      customPrefix={restProps.prefix}
    />
  )
}

FormikInput.defaultProps = {
  type: "text",
}

export default FormikInput
