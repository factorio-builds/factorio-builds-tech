import Description from "../../../ui/Description"
import * as S from "../build-page.styles"
import { TTabComponent } from "../tabs.component"
import Tab from "./tab.component"

const DetailsTab: TTabComponent = (props) => {
  return (
    <Tab {...props}>
      <h3>Description</h3>
      <S.Description>
        {props.build.description ? (
          <Description canLoadPictures={!props.payload.loading}>
            {props.build.description}
          </Description>
        ) : (
          <em>No description provided</em>
        )}
      </S.Description>
    </Tab>
  )
}

export default DetailsTab
