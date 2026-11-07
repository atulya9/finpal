import { StyleSheet } from 'react-native'
import { font, space } from './theme'

/** Box and text of a label chip on a row's title line; the measurer uses the same values. */
export const labelChipBox = {
  paddingHorizontal: space.xs,
  paddingVertical: 0,
  borderWidth: StyleSheet.hairlineWidth,
} as const

export const labelChipTextStyle = {
  fontSize: font.caption,
  fontWeight: '600',
} as const
