import * as React from "react"
import getConfig from "../../../utils/config"
import { IIcon } from "../../../types/models"
import * as S from "./item-icon.styles"

const { publicRuntimeConfig } = getConfig()

interface IItemIconProps {
  name: IIcon["name"]
  type: IIcon["type"]
  // only keep the space for the icon, don't load it yet
  isDeferred?: boolean
}

const ItemIcon: React.FC<IItemIconProps> = ({
  isDeferred = false,
  ...props
}) => {
  return (
    <S.ItemIconWrapper
      // before `src`: React sets the attributes in this order, and `src` alone
      // starts the download
      loading="lazy"
      {...props}
      data-testid="item-icon"
      src={
        isDeferred
          ? undefined
          : `${publicRuntimeConfig.cdnUrl}/icon/64/${props.type}/${props.name}.png`
      }
    />
  )
}

export default ItemIcon
