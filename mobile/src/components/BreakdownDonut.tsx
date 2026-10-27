import { StyleSheet, Text, View } from 'react-native'
import { PieChart } from 'react-native-gifted-charts'
import { categoryColor, toChartValue } from '../chartScale'
import { formatPaiseCompact } from '../format'
import { useTheme, useThemedStyles } from '../ThemeContext'
import { font, space, type ThemeColors } from '../theme'

export type BreakdownSlice = {
  name: string
  label: string
  spendPaise: number
  incomePaise: number
  unknown?: boolean
}

type Props = {
  slices: BreakdownSlice[]
  emptyText: string
}

export function BreakdownDonut({ slices, emptyText }: Props) {
  const { scheme } = useTheme()
  const { colors, styles } = useThemedStyles(makeStyles)
  const colored = slices.map((item, index) => ({
    item,
    color: categoryColor(index, Boolean(item.unknown), scheme),
    value: toChartValue(item.spendPaise),
  }))
  const pieData = colored
    .filter((s) => s.value > 0)
    .map((s) => ({
      value: s.value,
      color: s.color,
      text: s.item.name,
    }))
  const totalSpend = slices.reduce((sum, item) => sum + item.spendPaise, 0)

  return (
    <View style={styles.wrap}>
      {pieData.length > 0 ? (
        <PieChart
          data={pieData}
          donut
          radius={68}
          innerRadius={42}
          backgroundColor={colors.surface}
          innerCircleColor={colors.surface}
          centerLabelComponent={() => (
            <View style={styles.center}>
              <Text style={styles.centerValue}>{formatPaiseCompact(totalSpend)}</Text>
              <Text style={styles.centerHint}>spend</Text>
            </View>
          )}
        />
      ) : (
        <Text style={styles.empty}>{emptyText}</Text>
      )}
      <View style={styles.legend}>
        {colored.map(({ item, color }) => (
          <View key={item.name} style={styles.legendRow}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <Text style={styles.legendName} numberOfLines={1}>
              {item.label}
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
        ))}
      </View>
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: {
      alignItems: 'center',
      gap: space.md,
    },
    center: {
      alignItems: 'center',
    },
    centerValue: {
      fontSize: font.small,
      fontWeight: '700',
      color: colors.text,
    },
    centerHint: {
      fontSize: 10,
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.3,
    },
    empty: {
      fontSize: font.small,
      color: colors.textMuted,
    },
    legend: {
      alignSelf: 'stretch',
      gap: 6,
    },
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
    debit: { color: colors.debit },
    credit: { color: colors.credit },
    muted: { color: colors.textMuted },
  })
}
