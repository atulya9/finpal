import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { BottomSheet } from './BottomSheet'
import { useThemedStyles } from '../ThemeContext'
import { font, space, touchMin, type ThemeColors } from '../theme'

export function EditorChipSheet({ visible, title, onClose, children }: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
        <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={`Close ${title.toLowerCase()}`}>
          <Text style={styles.closeText}>Done</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </BottomSheet>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    title: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.text },
    close: { minHeight: touchMin, minWidth: touchMin, alignItems: 'center', justifyContent: 'center' },
    closeText: { fontSize: font.body, fontWeight: '600', color: colors.primary },
    scroll: { flexShrink: 1 },
    content: { paddingVertical: space.sm, gap: space.sm },
  })
}
