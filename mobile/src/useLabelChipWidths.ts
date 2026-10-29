import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { PixelRatio } from 'react-native'
import {
  chipWidthsSnapshot,
  MORE_CHIP_PROBE,
  requestChipWidths,
  subscribeChipWidths,
} from './labelChipWidths'

const SEP = '\u0000'

export type MeasuredChips = {
  /** Full chip width of each label, in order. */
  chipWidths: number[]
  /** Width of the "+N" chip. */
  moreWidth: number
}

/**
 * Chip widths for a row's labels, or null until every one is measured (the row
 * then uses the character rule). Requests the missing ones from the
 * `LabelChipMeasurer` and re-renders when they arrive.
 */
export function useLabelChipWidths(labels: readonly string[]): MeasuredChips | null {
  const scale = PixelRatio.getFontScale()
  // labels arrive as a fresh array each render; the joined names are the identity.
  const labelsKey = labels.join(SEP)
  const texts = useMemo(
    () => (labelsKey ? [...labelsKey.split(SEP), MORE_CHIP_PROBE] : []),
    [labelsKey],
  )
  const known = useSyncExternalStore(subscribeChipWidths, () => chipWidthsSnapshot(texts, scale))
  useEffect(() => {
    if (texts.length > 0) requestChipWidths(texts, scale)
  }, [texts, scale])
  return useMemo(() => {
    if (!known) return null
    const parts = known.split(',')
    if (parts.some((part) => part === '')) return null
    const all = parts.map(Number)
    return { chipWidths: all.slice(0, -1), moreWidth: all[all.length - 1] }
  }, [known])
}
