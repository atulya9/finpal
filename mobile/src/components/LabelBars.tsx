import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { categoryColor, visibleBarPx } from '../chartScale'
import { formatPaiseCompact } from '../format'
import type { LabelSpend } from '../monthSummary'
import { font, space, type ThemeColors } from '../theme'

const BAR_H = 8

type Props = {
  labels: LabelSpend[]
  /**
   * Catalog id for a row. Null keeps that row plain.
   * Together with `onPressLabel`, only resolved rows are pressable.
   */
  labelId?: (name: string) => string | null
  onPressLabel?: (name: string, id: string) => void
  monthLabel?: string
}

export function LabelBars({ labels, labelId, onPressLabel, monthLabel }: Props) {
  const { scheme } = useTheme()
  const { colors, styles } = useThemedStyles(makeStyles)
  const [trackW, setTrackW] = useState(0)
  const maxPaise = Math.max(
    1,
    ...labels.map((item) => Math.max(item.spendPaise, item.incomePaise)),
  )

  return (
    <View style={styles.wrap}>
      {labels.map((item, index) => {
        const color = categoryColor(index, false, scheme)
        const amount = item.spendPaise > 0 ? item.spendPaise : item.incomePaise
        const barW = visibleBarPx(amount, maxPaise, trackW)
        const body = (
          <>
            <View style={styles.legendRow}>
              <View style={[styles.swatch, { backgroundColor: color }]} />
              <Text style={styles.legendName} numberOfLines={1}>
                {item.name}
              </Text>
              <Text
                style={[
                  styles.legendValue,
                  item.spendPaise > 0
                    ? styles.debit
                    : item.incomePaise > 0
                      ? styles.credit
                      : styles.muted,
                ]}
              >
                {item.spendPaise > 0
                  ? `−${formatPaiseCompact(item.spendPaise)}`
                  : item.incomePaise > 0
                    ? `+${formatPaiseCompact(item.incomePaise)}`
                    : '0'}
              </Text>
            </View>
            <View
              style={styles.track}
              onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
            >
              {barW > 0 ? (
                <View
                  style={[
                    styles.fill,
                    {
                      width: barW,
                      backgroundColor:
                        item.spendPaise > 0 ? colors.debit : colors.credit,
                    },
                  ]}
                />
              ) : null}
            </View>
          </>
        )
        const id = labelId?.(item.name) ?? null
        if (!onPressLabel || !id) {
          return (
            <View key={item.name} style={styles.row}>
              {body}
            </View>
          )
        }
        const shownMonth = monthLabel ? ` in ${monthLabel}` : ''
        return (
          <Pressable
            key={item.name}
            onPress={() => onPressLabel(item.name, id)}
            style={({ pressed }) => [
              styles.row,
              styles.pressable,
              pressed && styles.pressed,
            ]}
            hitSlop={{ top: space.sm, bottom: space.sm }}
            accessibilityRole="button"
            accessibilityLabel={`Show ${item.name}${shownMonth}`}
          >
            {body}
          </Pressable>
        )
      })}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: space.md,
  },
  row: {
    gap: 6,
  },
  pressable: { cursor: 'pointer', justifyContent: 'center' },
  pressed: { opacity: 0.92 },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  swatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
  },
  legendName: {
    flex: 1,
    minWidth: 0,
    fontSize: font.small,
    fontWeight: '600',
    color: colors.text,
  },
  legendValue: {
    fontSize: font.small,
    fontWeight: '700',
  },
  track: {
    height: BAR_H,
    borderRadius: BAR_H / 2,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: BAR_H,
    borderRadius: BAR_H / 2,
  },
  debit: { color: colors.debit },
  credit: { color: colors.credit },
  muted: { color: colors.textMuted },
  })
}
