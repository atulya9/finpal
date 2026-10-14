import { Pressable, StyleSheet, Text, View } from 'react-native'
import { monthAbbr, type MonthSummary } from '../monthSummary'
import { type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

type Props = {
  months: MonthSummary[]
  selectedKey: string | null
  onSelect: (key: string) => void
}

export function NetYearChart({ months, selectedKey, onSelect }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const peak = Math.max(
    1,
    ...months.map((month) => Math.abs(month.netPaise)),
  )
  const halfPx = 36

  return (
    <View style={styles.row}>
      {months.map((month) => {
        const on = month.bucket.key === selectedKey
        const up = month.netPaise > 0
        const down = month.netPaise < 0
        const ratio = Math.abs(month.netPaise) / peak
        return (
          <Pressable
            key={month.bucket.key}
            style={styles.col}
            onPress={() => onSelect(month.bucket.key)}
            accessibilityRole="button"
            accessibilityLabel={month.bucket.title}
          >
            <View style={styles.plot}>
              <View style={styles.halfUp}>
                {up ? (
                  <View
                    style={[
                      styles.bar,
                      { height: Math.max(3, ratio * halfPx), backgroundColor: colors.credit },
                    ]}
                  />
                ) : null}
              </View>
              <View style={styles.halfDown}>
                {down ? (
                  <View
                    style={[
                      styles.bar,
                      { height: Math.max(3, ratio * halfPx), backgroundColor: colors.debit },
                    ]}
                  />
                ) : null}
              </View>
            </View>
            <Text style={[styles.lbl, on && styles.lblOn]}>
              {monthAbbr(month.bucket.from.getMonth())}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'stretch',
      height: 108,
      gap: 2,
    },
    col: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
    },
    plot: {
      flex: 1,
      width: '100%',
    },
    halfUp: {
      flex: 1,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    halfDown: {
      flex: 1,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'flex-start',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    bar: {
      width: '70%',
      borderRadius: 3,
    },
    lbl: {
      marginTop: 4,
      fontSize: 10,
      fontWeight: '700',
      color: colors.textMuted,
      letterSpacing: -0.3,
    },
    lblOn: {
      color: colors.primary,
    },
  })
}
