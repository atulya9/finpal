import { Image, StyleSheet, Text, View } from 'react-native'
import { accountIconSource } from '../accountIcons'
import type { AccountType } from '../db/types'
import { accountDisplayEmoji } from '../format'
import { useTheme } from '../ThemeContext'

type Props = {
  iconKey?: string | null
  emoji?: string | null
  type: AccountType
  name?: string
  size?: number
}

export function AccountIcon({
  iconKey,
  emoji,
  type,
  size = 36,
}: Props) {
  const { colors } = useTheme()
  const source = accountIconSource(iconKey)
  const radius = size * 0.28

  if (source) {
    const fillTile = iconKey === 'cash'
    return (
      <View
        style={[
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: fillTile ? '#15803d' : colors.surface,
            borderWidth: fillTile ? 0 : StyleSheet.hairlineWidth,
            borderColor: colors.border,
          },
        ]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Image
          source={source}
          style={{
            width: fillTile ? size : size * 0.82,
            height: fillTile ? size : size * 0.82,
          }}
          resizeMode="contain"
        />
      </View>
    )
  }

  const mark = accountDisplayEmoji({
    emoji,
    icon_key: iconKey,
    type,
  })
  const fontSize = size * 0.56
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Text style={{ fontSize, lineHeight: fontSize + 2 }}>{mark}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
})
