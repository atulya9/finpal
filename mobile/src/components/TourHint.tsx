import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { showTourHint } from '../onboarding'
import { loadSettings, updateSettings } from '../storage'
import { font, radius, space, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { hintTourFor } from '../tour'
import { useTour } from '../TourContext'
import { Button, IconButton } from '../ui'

type Props = {
  /** Place key from `tourPlaceKey`, such as `Settings:Budgets`. */
  place: string
}

/**
 * One-time banner at the top of a screen that has a tour.
 * Marked when shown, so leaving the screen still counts as once.
 */
export function TourHint({ place }: Props) {
  const { start, tourId } = useTour()
  const { styles } = useThemedStyles(makeStyles)
  const [open, setOpen] = useState(false)
  const marked = useRef(false)

  useEffect(() => {
    if (tourId || marked.current) return
    let alive = true
    void loadSettings().then((settings) => {
      if (!alive || marked.current) return
      if (!showTourHint(settings, place, false)) return
      marked.current = true
      setOpen(true)
      void updateSettings({ hintsSeen: { [place]: true } }).catch(() => {})
    })
    return () => {
      alive = false
    }
  }, [place, tourId])

  useEffect(() => {
    if (tourId) setOpen(false)
  }, [tourId])

  const id = hintTourFor(place)
  if (!open || tourId != null || !id) return null
  const tourToStart = id

  function dismiss() {
    setOpen(false)
    void updateSettings({ hintsSeen: { [place]: true } }).catch(() => {})
  }

  function take() {
    setOpen(false)
    void updateSettings({ hintsSeen: { [place]: true } }).catch(() => {})
    start(tourToStart)
  }

  return (
    <View style={styles.banner}>
      <View style={styles.copy}>
        <Text style={styles.text}>New here? Take the 30-second tour.</Text>
        <Button
          size="sm"
          label="Take the tour"
          onPress={take}
          accessibilityLabel="Take the tour"
        />
      </View>
      <IconButton
        icon="close"
        tone="muted"
        accessibilityLabel="Dismiss tour hint"
        onPress={dismiss}
      />
    </View>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    banner: {
      marginHorizontal: space.lg,
      marginTop: space.md,
      paddingVertical: space.sm,
      paddingLeft: space.md,
      paddingRight: space.xs,
      borderRadius: radius.lg,
      backgroundColor: colors.primaryMuted,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
    },
    copy: {
      flex: 1,
      gap: space.xs,
    },
    text: {
      fontSize: font.small,
      lineHeight: 18,
      color: colors.text,
    },
  })
}
