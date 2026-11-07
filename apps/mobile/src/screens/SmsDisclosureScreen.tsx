import { useEffect } from 'react'
import { BackHandler, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { SMS_DISCLOSURE } from '../sms/disclosure'
import { font, space, type ThemeColors } from '../theme'
import { ContentColumn } from '../ui/ContentColumn'
import { useThemedStyles } from '../ThemeContext'
import { Button } from '../ui'

type Props = {
  onAgree: () => void
  onNotNow: () => void
}

/**
 * Prominent disclosure on its own screen, immediately before the Android SMS
 * permission dialog. Hardware back is Not now, not consent.
 */
export function SmsDisclosureScreen({ onAgree, onNotNow }: Props) {
  const { styles } = useThemedStyles(makeStyles)

  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onNotNow()
      return true
    })
    return () => sub.remove()
  }, [onNotNow])

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <ContentColumn>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          alwaysBounceVertical={false}
        >
          <Text style={styles.title} accessibilityRole="header">
            {SMS_DISCLOSURE.title}
          </Text>
          {SMS_DISCLOSURE.paragraphs.map((paragraph) => (
            <Text key={paragraph} style={styles.body}>
              {paragraph}
            </Text>
          ))}
        </ScrollView>
        <View style={styles.footer}>
          <Button label={SMS_DISCLOSURE.agree} onPress={onAgree} />
          <Button variant="secondary" label={SMS_DISCLOSURE.notNow} onPress={onNotNow} />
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
    scroll: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: space.lg,
      paddingTop: space.xl,
      paddingBottom: space.xl,
      gap: space.lg,
    },
    title: {
      fontSize: font.title,
      fontWeight: '700',
      color: colors.text,
    },
    body: {
      fontSize: font.body,
      lineHeight: 24,
      color: colors.text,
    },
    footer: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      gap: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
  })
}
