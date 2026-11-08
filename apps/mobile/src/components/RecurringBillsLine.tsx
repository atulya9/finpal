import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { loadRecurringMonth, today } from '../db/recurring'
import { formatPaiseAsInr } from '../format'
import { recurringMonth, recurringMonthLine } from '../recurring'
import { font, opacity, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

type Line = NonNullable<ReturnType<typeof recurringMonthLine>> & { duePaise: number }

/** One tappable line on Activity: "Bills: 5 of 7 paid · ₹6,840 due ›". Nothing when no bills. */
export function RecurringBillsLine({
  month,
  refreshKey,
  onPress,
}: {
  month: string
  refreshKey: number
  onPress: () => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [line, setLine] = useState<Line | null>(null)

  useEffect(() => {
    let live = true
    void loadRecurringMonth(month)
      .then((data) => {
        if (!live) return
        if (data.series.length === 0) {
          setLine(null)
          return
        }
        const summary = recurringMonth(data, month, today())
        const next = recurringMonthLine(summary)
        setLine(next ? { ...next, duePaise: summary.duePaise } : null)
      })
      .catch((error: unknown) => {
        console.warn('recurring line', error)
        if (live) setLine(null)
      })
    return () => {
      live = false
    }
  }, [month, refreshKey])

  if (!line) return null
  const right = line.right ? `${formatPaiseAsInr(line.duePaise)} due` : null
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.line,
        line.attention && styles.attention,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={[line.left, right].filter(Boolean).join(', ')}
      accessibilityHint="Opens recurring bills for this month"
    >
      <View style={styles.left}>
        <Ionicons
          name={line.attention ? 'alert-circle-outline' : 'repeat'}
          size={18}
          color={line.attention ? colors.danger : colors.primary}
        />
        <Text style={styles.text} numberOfLines={1}>
          {line.left}
        </Text>
      </View>
      <Text style={styles.text} numberOfLines={1}>
        {right ? `${right} ›` : '›'}
      </Text>
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    line: {
      minHeight: touchMin,
      marginTop: space.sm,
      paddingHorizontal: space.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.primaryMuted,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.sm,
    },
    attention: { borderColor: colors.danger },
    left: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
    text: { fontSize: font.small, fontWeight: '600', color: colors.text, flexShrink: 1 },
    pressed: { opacity: opacity.pressed },
  })
}
