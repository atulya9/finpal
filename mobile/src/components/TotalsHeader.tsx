import { StyleSheet, Text } from 'react-native'
import type { ActivityTotals } from '../activityTotals'
import { formatPaiseAsInr, formatPaiseCompact } from '../format'
import { font, space, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'

type Props = {
  totals: ActivityTotals
  /** What narrows these totals. Null when they cover every row in the period. */
  caption?: string | null
}

/** Whole rupees when there are no paise, so the net stays on one line. */
function formatActivityNet(paise: number): string {
  const text = formatPaiseAsInr(Math.abs(paise))
  const shown = text.endsWith('.00') ? text.slice(0, -3) : text
  return paise < 0 ? `−${shown}` : shown
}

/** Net, income, spend, and an optional line naming what narrowed them. */
export function TotalsHeader({ totals, caption }: Props) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <>
      <Text
        style={[
          styles.hero,
          totals.net > 0 ? styles.credit : totals.net < 0 ? styles.debit : null,
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.55}
      >
        {formatActivityNet(totals.net)}
      </Text>
      <Text style={styles.heroSub}>
        <Text style={styles.credit}>
          {formatPaiseCompact(totals.income)} income
        </Text>
        {' · '}
        <Text style={styles.debit}>
          {formatPaiseCompact(totals.spend)} spend
        </Text>
        {totals.transferred > 0 ? (
          <Text style={styles.moved}>
            {' · '}
            {formatPaiseCompact(totals.transferred)} moved
          </Text>
        ) : null}
      </Text>
      {caption ? (
        <Text style={styles.totalsNarrow} numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
    </>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    hero: {
      marginTop: space.sm,
      paddingHorizontal: space.lg,
      fontSize: font.hero,
      fontWeight: '600',
      letterSpacing: -0.8,
      color: colors.text,
    },
    heroSub: {
      marginTop: space.sm,
      paddingHorizontal: space.lg,
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
    },
    totalsNarrow: {
      marginTop: space.xxs,
      paddingHorizontal: space.lg,
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.textMuted,
    },
    moved: { color: colors.textMuted, fontWeight: '600' },
    debit: { color: colors.debit },
    credit: { color: colors.credit },
  })
}
