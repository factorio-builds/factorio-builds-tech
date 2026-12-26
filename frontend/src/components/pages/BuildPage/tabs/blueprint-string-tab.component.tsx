import * as S from "../build-page.styles"
import { ITabComponentProps, TTabComponent } from "../tabs.component"
import { useBlueprintString } from "../useBlueprintString"
import Tab from "./tab.component"

const BlueprintString = ({ build, payload }: ITabComponentProps) => {
  const { encoded, error } = useBlueprintString(build, payload)
  if (!encoded) return <>{error ? "error?" : "loading..."}</>

  return (
    <S.BlueprintData
      value={encoded}
      readOnly
      onClick={(e) => e.currentTarget.select()}
    />
  )
}

const BlueprintStringTab: TTabComponent = (props) => {
  return (
    <Tab {...props} lazy>
      <BlueprintString {...props} />
    </Tab>
  )
}

export default BlueprintStringTab
