import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { BottomSheet } from './BottomSheet'
import { useThemedStyles } from '../ThemeContext'
import { font, space, type ThemeColors } from '../theme'
import { Button } from '../ui'

export function EditorChipSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Button
          variant="text"
          size="sm"
          label="Done"
          onPress={onClose}
          accessibilityLabel={`Close ${title.toLowerCase()}`}
          style={styles.done}
        />
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </BottomSheet>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    title: { flex: 1, fontSize: font.body, fontWeight: '700', color: colors.text },
    done: { alignSelf: 'center' },
    scroll: { flexShrink: 1 },
    content: { paddingVertical: space.sm, gap: space.sm },
  })
}
