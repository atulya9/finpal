import { StyleSheet, Text, View } from 'react-native'
import { useSyncExternalStore } from 'react'
import { labelChipBox, labelChipTextStyle } from '../labelChipStyle'
import {
  chipWidthsVersion,
  pendingChipTexts,
  setChipWidth,
  subscribeChipWidths,
} from '../labelChipWidths'

/**
 * Mounted once in the app shell. Rows ask for chip widths they don't know
 * (`useLabelChipWidths`); this lays each one out invisibly, reports the width
 * to the cache, and stops rendering it. Nothing is drawn per row or per frame.
 */
export function LabelChipMeasurer() {
  useSyncExternalStore(subscribeChipWidths, chipWidthsVersion)
  const pending = pendingChipTexts()
  if (pending.length === 0) return null
  return (
    <View
      style={styles.host}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {pending.map(({ text, scale }) => (
        <View
          key={`${scale}|${text}`}
          style={styles.chip}
          onLayout={(e) => setChipWidth(text, scale, Math.ceil(e.nativeEvent.layout.width))}
        >
          <Text style={labelChipTextStyle} numberOfLines={1}>
            {text}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  // Wide enough that no label wraps; each chip hugs its text.
  host: { position: 'absolute', top: 0, left: 0, width: 4096, opacity: 0 },
  chip: { ...labelChipBox, alignSelf: 'flex-start' },
})
