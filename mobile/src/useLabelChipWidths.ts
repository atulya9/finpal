import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useWindowDimensions } from 'react-native'
import {
  chipWidthsSnapshot,
  getChipWidth,
  measuredChipPrefix,
  MORE_CHIP_PROBE,
  requestChipWidths,
  subscribeChipWidths,
  type MeasuredChipPrefix,
} from './labelChipWidths'

const SEP = '\u0000'

export type MeasuredChips = MeasuredChipPrefix

/**
 * Chip widths for a row's labels. The first time a label set shows up, this
 * stays null until the "+N" probe and every label are measured, and the row
 * uses the character rule once. A later unmeasured label does not drop back
 * to that rule: the measured prefix is returned and `pending` counts the rest.
 * `fontScale` is reactive, so a text-size change asks again.
 */
export function useLabelChipWidths(labels: readonly string[]): MeasuredChips | null {
  const { fontScale } = useWindowDimensions()
  // labels arrive as a fresh array each render; the joined names are the identity.
  const labelsKey = labels.join(SEP)
  const texts = useMemo(
    () => (labelsKey ? [...labelsKey.split(SEP), MORE_CHIP_PROBE] : []),
    [labelsKey],
  )
  const known = useSyncExternalStore(subscribeChipWidths, () =>
    chipWidthsSnapshot(texts, fontScale),
  )
  useEffect(() => {
    if (texts.length > 0) requestChipWidths(texts, fontScale)
  }, [texts, fontScale])
  // Cold set: partial arrivals would cascade. A set that already has a width uses it.
  const generation = `${fontScale}|${labelsKey}`
  const gate = useRef({ generation: '', wait: false })
  if (gate.current.generation !== generation) {
    const any = texts.slice(0, -1).some((text) => getChipWidth(text, fontScale) !== undefined)
    gate.current = { generation, wait: texts.length > 1 && !any }
  }
  const waitForAll = gate.current.wait
  return useMemo(() => {
    const measured = measuredChipPrefix(texts, fontScale)
    if (!measured) return null
    if (waitForAll && measured.pending > 0) return null
    return measured
  }, [known, texts, fontScale, waitForAll])
}
