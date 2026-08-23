import { BarChart } from 'react-native-gifted-charts'
import { formatChartLabel, toChartValue, visibleBarValue } from '../chartScale'
import type { MonthSummary } from '../monthSummary'
import { useTheme } from '../ThemeContext'
import { font } from '../theme'

const CHART_H = 132

type Props = {
  months: MonthSummary[]
  selectedKey: string | null
  onSelect: (key: string) => void
}

export function MonthTrendChart({ months, selectedKey, onSelect }: Props) {
  const { colors } = useTheme()
  if (months.length === 0) return null

  const maxValue = Math.max(
    1,
    ...months.flatMap((month) => [
      toChartValue(month.incomePaise),
      toChartValue(month.spendPaise),
    ]),
  )

  const data = months.flatMap((month) => {
    const on = month.bucket.key === selectedKey
    const jan = month.bucket.from.getMonth() === 0
    const year = String(month.bucket.from.getFullYear()).slice(2)
    const label = jan ? `${month.bucket.shortLabel}\n'${year}` : month.bucket.shortLabel
    return [
      {
        value: visibleBarValue(toChartValue(month.incomePaise), maxValue, CHART_H),
        label,
        labelWidth: 36,
        frontColor: on ? colors.creditEmphasis : colors.credit,
        spacing: 3,
        labelTextStyle: {
          color: on ? colors.primary : colors.textMuted,
          fontSize: 10,
          fontWeight: on ? ('700' as const) : ('600' as const),
          textAlign: 'center' as const,
        },
        onPress: () => onSelect(month.bucket.key),
      },
      {
        value: visibleBarValue(toChartValue(month.spendPaise), maxValue, CHART_H),
        frontColor: on ? colors.debitEmphasis : colors.debit,
        onPress: () => onSelect(month.bucket.key),
      },
    ]
  })

  return (
    <BarChart
      data={data}
      height={CHART_H}
      barWidth={10}
      spacing={18}
      initialSpacing={10}
      endSpacing={20}
      labelsExtraHeight={22}
      xAxisLabelsHeight={28}
      xAxisTextNumberOfLines={2}
      barBorderRadius={3}
      noOfSections={3}
      rulesColor={colors.border}
      xAxisColor={colors.border}
      yAxisColor={colors.border}
      yAxisTextStyle={{ color: colors.textMuted, fontSize: font.caption }}
      xAxisLabelTextStyle={{ color: colors.textMuted, fontSize: 10 }}
      formatYLabel={formatChartLabel}
      yAxisLabelWidth={36}
      scrollToEnd
      nestedScrollEnabled
      showScrollIndicator
      disableScroll={false}
    />
  )
}
