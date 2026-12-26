import React from "react"
import { useState } from "react"
import Copy from "../../../icons/copy"
import { copyText } from "../../../utils/clipboard"
import Button from "../../ui/Button"
import { IButtonProps } from "../Button/button.component"

interface ICopyToClipboardProps extends IButtonProps {
  toCopy: string | (() => string | Promise<string>)
}

const CopyToClipboard = ({
  toCopy,
  children,
  ...restProps
}: React.PropsWithChildren<ICopyToClipboardProps>): JSX.Element => {
  const [state, setState] = useState<"idle" | "copying" | "failed">("idle")

  const copyToClipboard = async () => {
    const text = typeof toCopy === "string" ? toCopy : toCopy()
    if (typeof text !== "string") setState("copying")
    try {
      await copyText(text)
      setState("idle")
    } catch {
      setState("failed")
    }
  }

  return (
    <Button
      onClick={copyToClipboard}
      disabled={state === "copying"}
      {...restProps}
    >
      <Copy />{" "}
      {state === "copying"
        ? "Copying..."
        : state === "failed"
          ? "Copy failed, try again"
          : children}
    </Button>
  )
}

const MemoizedCopyToClipboard =
  React.memo<typeof CopyToClipboard>(CopyToClipboard)

export const CopyStringToClipboard = ({
  toCopy,
  ...restProps
}: ICopyToClipboardProps): JSX.Element => {
  return (
    <MemoizedCopyToClipboard toCopy={toCopy} {...restProps}>
      Copy to clipboard
    </MemoizedCopyToClipboard>
  )
}

export const CopyJsonToClipboard = ({
  toCopy,
  ...restProps
}: ICopyToClipboardProps): JSX.Element => {
  return (
    <MemoizedCopyToClipboard toCopy={toCopy} {...restProps}>
      Copy JSON to clipboard
    </MemoizedCopyToClipboard>
  )
}
