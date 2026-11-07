import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import { appLock } from '../appLockDevice'
import { font, space, type ThemeColors } from '../theme'
import { Button } from '../ui'
import { ContentColumn } from '../ui/ContentColumn'
import { useThemedStyles } from '../ThemeContext'

type Props = {
  /** `available` is false when the phone lost its screen lock after the launch check. */
  onUnlocked: (available: boolean) => void
}

/** Cold start with the lock on. Shown in place of the tabs, so nothing renders behind it. */
export function LockScreen({ onUnlocked }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const asking = useRef(false)
  const asked = useRef(false)

  const ask = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    setBusy(true)
    const result = await appLock.unlock()
    asking.current = false
    setBusy(false)
    if (result === 'denied') setDenied(true)
    else onUnlocked(result === 'unlocked')
  }, [onUnlocked])

  // Ask once by itself. The prompt moves AppState through inactive, so asking
  // on every return to active would reopen it straight after a cancel.
  useEffect(() => {
    const askOnce = () => {
      if (asked.current || AppState.currentState !== 'active') return
      asked.current = true
      void ask()
    }
    askOnce()
    const sub = AppState.addEventListener('change', askOnce)
    return () => sub.remove()
  }, [ask])

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <ContentColumn>
        <View style={styles.body}>
          <Ionicons name="lock-closed-outline" size={48} color={colors.primary} />
          <Text style={styles.title} accessibilityRole="header">
            Finpal is locked
          </Text>
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {denied ? 'Not unlocked. Try again to see your money.' : 'Unlock to see your money.'}
          </Text>
          <Button
            label={denied ? 'Try again' : 'Unlock'}
            onPress={() => void ask()}
            disabled={busy}
            style={styles.action}
          />
        </View>
      </ContentColumn>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    body: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      alignSelf: 'stretch',
      paddingHorizontal: space.xl,
      gap: space.lg,
    },
    action: {
      alignSelf: 'stretch',
    },
    title: {
      fontSize: font.title,
      fontWeight: '700',
      textAlign: 'center',
      color: colors.text,
    },
    note: {
      fontSize: font.body,
      lineHeight: 24,
      textAlign: 'center',
      color: colors.textMuted,
    },
  })
}
