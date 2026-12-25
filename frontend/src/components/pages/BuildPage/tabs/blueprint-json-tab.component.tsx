import React from "react"
import ClientOnly from "../../../../lib/ClientOnly"
import { decodeBlueprint } from "../../../../utils/blueprint"
import * as S from "../build-page.styles"
import { TTabComponent } from "../tabs.component"
import Tab from "./tab.component"

const BlueprintJson = ({ encoded }: { encoded: string }): JSX.Element => {
  const stringified = React.useMemo(
    () => JSON.stringify(decodeBlueprint(encoded), null, 1),
    [encoded]
  )

  return (
    <S.BlueprintData
      value={stringified}
      readOnly
      onClick={(e) => e.currentTarget.select()}
    />
  )
}

const BlueprintJsonTab: TTabComponent = (props) => {
  // The JSON can be ten times the size of the string: keep it out of the HTML.
  return (
    <Tab {...props} lazy>
      <ClientOnly fallback="loading...">
        <BlueprintJson encoded={props.build.latest_version.payload.encoded} />
      </ClientOnly>
    </Tab>
  )
}

export default BlueprintJsonTab
