import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { AccountIcon } from './AccountIcon'
import { formatCategoryLabel, formatTxnAccount } from '../format'
import { quickChips } from '../quickChips'
import type { AccountRecord } from '../storage'
import { font, space } from '../theme'
import { Chip } from '../ui'

/** "HDFC ··4821" for an account record. */
export function accountCaption(account: AccountRecord): string {
  return (
    formatTxnAccount(
      {
        name: account.name,
        institution: account.institution,
        last4: account.last4,
        type: account.type,
        iconKey: account.icon_key,
      },
      { fallback: 'bank' },
    ) ?? account.name
  )
}

/** An account as a chip, with its icon. Add picks with it; the editor opens a sheet. */
export function AccountChip({
  account,
  selected,
  onPress,
  label = accountCaption(account),
  accessibilityLabel = account.name,
}: {
  account: AccountRecord
  selected?: boolean
  onPress: () => void
  label?: string
  accessibilityLabel?: string
}) {
  return (
    <Chip
      size="sm"
      label={label}
      selected={selected}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      leading={
        <AccountIcon
          iconKey={account.icon_key}
          emoji={account.emoji}
          type={account.type}
          name={account.name}
          size={18}
        />
      }
      style={styles.shrink}
    />
  )
}

/** A category as a chip, with its emoji. */
export function CategoryChip({
  name,
  emoji,
  selected,
  onPress,
}: {
  name: string
  emoji?: string | null
  selected: boolean
  onPress: () => void
}) {
  return (
    <Chip
      size="sm"
      label={name}
      selected={selected}
      onPress={onPress}
      accessibilityLabel={formatCategoryLabel(name, emoji ?? null)}
      leading={emoji ? <Text style={styles.emoji}>{emoji}</Text> : undefined}
    />
  )
}

/**
 * The first few options as chips (selected ones always included), then "···"
 * for the full list. Category, Labels and Accounts on Add and Edit all use it.
 */
export function QuickChipCloud<T>({
  items,
  keyOf,
  isSelected,
  renderChip,
  onMore,
  moreLabel,
  align = 'start',
}: {
  items: readonly T[]
  keyOf: (item: T) => string
  isSelected: (item: T) => boolean
  renderChip: (item: T, selected: boolean) => ReactNode
  onMore: () => void
  /** Screen-reader name of "···", e.g. "All labels". */
  moreLabel: string
  align?: 'start' | 'center'
}) {
  const { shown, more } = quickChips(items, isSelected)
  return (
    <View style={[styles.cloud, align === 'center' && styles.centered]}>
      {shown.map((item) => (
        <View key={keyOf(item)} style={styles.item}>
          {renderChip(item, isSelected(item))}
        </View>
      ))}
      {more ? <Chip size="sm" label="···" onPress={onMore} accessibilityLabel={moreLabel} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  cloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'flex-start',
    gap: space.sm,
    width: '100%',
  },
  centered: { justifyContent: 'center' },
  item: { maxWidth: '100%' },
  shrink: { flexShrink: 1, maxWidth: '100%' },
  emoji: { fontSize: font.small },
})
