import { Image, StyleSheet, Text, View } from 'react-native'
import { accountMark } from '../accountCatalog'
import { accountIconSource } from '../accountIcons'
import type { AccountType } from '../db/types'
import { colors } from '../theme'

const TYPE_FALLBACK: Record<AccountType, { initials: string; color: string }> = {
  cash: { initials: '₹', color: '#15803d' },
  bank: { initials: 'B', color: '#0f4c81' },
  credit_card: { initials: 'C', color: '#6b2d5b' },
  wallet: { initials: 'W', color: '#5f259f' },
  other: { initials: 'A', color: '#475569' },
}

type Props = {
  iconKey?: string | null
  type: AccountType
  name?: string
  size?: number
}

export function AccountIcon({
  iconKey,
  type,
  name,
  size = 36,
}: Props) {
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

  const mark = accountMark(iconKey)
  const fallback = TYPE_FALLBACK[type]
  const initials =
    mark?.initials ??
    (name?.trim() ? name.trim().slice(0, 1).toUpperCase() : fallback.initials)
  const background = mark?.color ?? fallback.color
  const color = mark?.textColor ?? '#ffffff'
  const fontSize =
    initials.length > 3
      ? size * 0.28
      : initials.length > 2
        ? size * 0.32
        : size * 0.4

  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: background,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Text
        style={[styles.initials, { color, fontSize, lineHeight: fontSize + 2 }]}
        numberOfLines={1}
      >
        {initials}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    fontWeight: '800',
    letterSpacing: -0.4,
  },
})
