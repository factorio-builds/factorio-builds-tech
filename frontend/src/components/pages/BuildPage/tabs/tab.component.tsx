import React from "react"
import cx from "classnames"
import isEqual from "lodash/isEqual"
import * as S from "../build-page.styles"
import { ITabComponentProps } from "../tabs.component"

interface ITabProps extends ITabComponentProps {
  /** Leaves the content out until the tab is first opened, and keeps it after. */
  lazy?: boolean
}

const Tab: React.FC<ITabProps> = (props) => {
  const [opened, setOpened] = React.useState(props.isActive)
  if (props.isActive && !opened) setOpened(true)

  return (
    <S.TabWrapper className={cx({ "is-active": props.isActive })}>
      {(opened || !props.lazy) && props.children}
    </S.TabWrapper>
  )
}

export default React.memo(Tab, isEqual)
