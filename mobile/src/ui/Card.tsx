import type { ReactNode } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useThemedStyles } from '../ThemeContext'
import { font, radius, space, type ThemeColors } from '../theme'

type CardProps = {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  /** Padding `space.lg`. Turn off when children (rows) pad themselves. */
  padded?: boolean
}

/** Surface for a group of rows or a short block of content. */
export function Card({ children, style, padded = true }: CardProps) {
  const { styles } = useThemedStyles(makeStyles)
  return <View style={[styles.card, padded && styles.padded, style]}>{children}</View>
}

type SectionProps = {
  title?: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}

/** Optional heading above a card or a block of rows. */
export function Section({ title, children, style }: SectionProps) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={style}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      // Black palette: surface matches the page, so the hairline marks the card.
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    padded: {
      padding: space.lg,
    },
    sectionTitle: {
      fontSize: font.small,
      fontWeight: '600',
      color: colors.textMuted,
      marginBottom: space.sm,
      marginHorizontal: space.xs,
    },
  })
}
