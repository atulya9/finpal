import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { AccountIcon } from './AccountIcon'
import { visibleBarPx } from '../chartScale'
import { useThemedStyles } from '../ThemeContext'
import { formatPaiseCompact, formatTxnAccount } from '../format'
import type { AccountSpend } from '../monthSummary'
import { font, space, type ThemeColors } from '../theme'

const TRACK_H = 10

type Props = {
  accounts: AccountSpend[]
}

export function AccountSplitChart({ accounts }: Props) {
  const { styles } = useThemedStyles(makeStyles)
  const [trackW, setTrackW] = useState(0)
  const maxPaise = Math.max(
    1,
    ...accounts.flatMap((a) => [a.spendPaise, a.incomePaise]),
  )

  return (
    <View style={styles.list}>
      {accounts.map((item) => {
        const name = item.id
          ? (formatTxnAccount(
              {
                name: item.name,
                institution: item.institution,
                last4: item.last4,
                type: item.type,
                iconKey: item.iconKey,
              },
              { fallback: 'bank' },
            ) ?? item.name)
          : item.name
        const spendW = visibleBarPx(item.spendPaise, maxPaise, trackW)
        const incomeW = visibleBarPx(item.incomePaise, maxPaise, trackW)
        return (
          <View key={item.id ?? 'none'} style={styles.row}>
            <View style={styles.titleRow}>
              {item.type ? (
                <AccountIcon
                  iconKey={item.iconKey}
                  type={item.type}
                  name={item.name}
                  size={18}
                />
              ) : (
                <View style={styles.iconSpacer} />
              )}
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
            </View>
            <View style={styles.barRow}>
              <Text style={[styles.amount, styles.spend]} numberOfLines={1}>
                {item.spendPaise > 0
                  ? `−${formatPaiseCompact(item.spendPaise)}`
                  : ''}
              </Text>
              <View
                style={styles.spendTrack}
                onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
              >
                {spendW > 0 ? (
                  <View style={[styles.spendFill, { width: spendW }]} />
                ) : null}
              </View>
              <View style={styles.mid} />
              <View style={styles.incomeTrack}>
                {incomeW > 0 ? (
                  <View style={[styles.incomeFill, { width: incomeW }]} />
                ) : null}
              </View>
              <Text style={[styles.amount, styles.income]} numberOfLines={1}>
                {item.incomePaise > 0
                  ? `+${formatPaiseCompact(item.incomePaise)}`
                  : ''}
              </Text>
            </View>
          </View>
        )
      })}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  list: {
    gap: space.md,
  },
  row: {
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  iconSpacer: {
    width: 18,
    height: 18,
  },
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: font.small,
    fontWeight: '600',
    color: colors.text,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  amount: {
    width: 52,
    fontSize: 11,
    fontWeight: '700',
  },
  spend: {
    color: colors.debit,
    textAlign: 'right',
  },
  income: {
    color: colors.credit,
    textAlign: 'left',
  },
  spendTrack: {
    flex: 1,
    height: TRACK_H,
    overflow: 'hidden',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  spendFill: {
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    backgroundColor: colors.debit,
  },
  incomeTrack: {
    flex: 1,
    height: TRACK_H,
    overflow: 'hidden',
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  incomeFill: {
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    backgroundColor: colors.credit,
  },
  mid: {
    width: 1,
    height: 16,
    backgroundColor: colors.border,
  },
  })
}
