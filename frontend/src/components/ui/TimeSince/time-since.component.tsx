import React from "react"
import { formatSince } from "../../../utils/date"

interface ITimeSinceProps {
  date: string
}

/**
 * How long ago a date was. Time passes between the render of the server and that
 * of the browser, so the two can differ. Without `suppressHydrationWarning`,
 * React would throw away the HTML of the server and render the whole page again.
 */
const TimeSince: React.FC<ITimeSinceProps> = ({ date }) => (
  <span suppressHydrationWarning>{formatSince(date)}</span>
)

export default TimeSince
