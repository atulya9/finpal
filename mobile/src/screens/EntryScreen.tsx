import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker'
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import { formatPaiseAsInr, parseRupeesToPaise } from '../format'
import {
  filterLabels,
  normalizeLabel,
  parseEntryInput,
} from '../parseEntry'
import {
  loadLabels,
  loadTransactions,
  newId,
  saveTransactions,
  touchLabels,
} from '../storage'
import { colors, font, space, touchMin } from '../theme'
import type { ManualTransaction, TxDirection } from '../types'

type Props = {
  focusKey?: number
  onSaved?: () => void
}

const CHIP_ROW_HEIGHT = touchMin
const CHIP_ROWS = 3
const CHIP_SLOT_HEIGHT =
  CHIP_ROW_HEIGHT * CHIP_ROWS + space.sm * (CHIP_ROWS - 1)
/** ~one chip tall so overflow is obvious (chip height is CHIP_ROW_HEIGHT - 4). */
const CHIP_FADE_HEIGHT = CHIP_ROW_HEIGHT
/**
 * Stronger stepped opacities for a soft edge fade (no native gradient module).
 * Starts nearly solid so clipped chips dissolve over ~one label height.
 */
const FADE_STEPS_DOWN = [0.15, 0.28, 0.42, 0.55, 0.68, 0.8, 0.9, 0.97] as const
const FADE_STEPS_UP = [...FADE_STEPS_DOWN].reverse()

type ChipItem = { key: string; label: string; isNew?: boolean }

function ChipEdgeFade({
  edge,
  style,
}: {
  edge: 'top' | 'bottom'
  style: object
}) {
  const steps = edge === 'top' ? FADE_STEPS_UP : FADE_STEPS_DOWN
  return (
    <View pointerEvents="none" style={style}>
      {steps.map((opacity, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            backgroundColor: colors.background,
            opacity,
          }}
        />
      ))}
    </View>
  )
}

/**
 * Landing entry: free-form field, 3-row label chip cloud, datetime,
 * Save (Expense | Income) fixed at the bottom of the screen.
 */
export function EntryScreen({ focusKey = 0, onSaved }: Props) {
  const inputRef = useRef<TextInput>(null)
  const insets = useSafeAreaInsets()

  const [text, setText] = useState('')
  const [allLabels, setAllLabels] = useState<string[]>([])
  const [when, setWhen] = useState(() => new Date())
  const [iosPickerOpen, setIosPickerOpen] = useState(false)
  /** Show edge fades only when content overflows the 3-row slot. */
  const [chipCanScrollUp, setChipCanScrollUp] = useState(false)
  const [chipCanScrollDown, setChipCanScrollDown] = useState(false)
  const chipViewportH = useRef(CHIP_SLOT_HEIGHT)
  const chipContentH = useRef(0)
  const chipScrollY = useRef(0)

  const updateChipFades = useCallback(() => {
    const viewH = chipViewportH.current
    const contentH = chipContentH.current
    const y = chipScrollY.current
    const overflow = contentH > viewH + 2
    setChipCanScrollUp(overflow && y > 2)
    setChipCanScrollDown(overflow && y + viewH < contentH - 2)
  }, [])

  const reloadLabels = useCallback(async () => {
    setAllLabels(await loadLabels())
  }, [])

  useEffect(() => {
    void reloadLabels()
  }, [reloadLabels, focusKey])

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 300)
    return () => clearTimeout(t)
  }, [focusKey])

  const parsed = useMemo(() => parseEntryInput(text), [text])
  const amountPaise = parsed.amountPaise
  const entryLabels = parsed.labelTokens
  const showPreview = amountPaise !== null && amountPaise > 0

  const visibleLabels = useMemo(
    () => filterLabels(allLabels, text),
    [allLabels, text],
  )

  const canCreateLabel = useMemo(() => {
    if (text === '' || text.endsWith(' ')) return false
    const trailing = text.match(/(\S+)$/)
    if (!trailing) return false
    const last = trailing[1]!
    if (parseRupeesToPaise(last) !== null) return false
    const key = normalizeLabel(last)
    return key.length > 0 && !allLabels.includes(key)
  }, [allLabels, text])

  const createLabelKey = useMemo(() => {
    if (!canCreateLabel) return ''
    const trailing = text.match(/(\S+)$/)
    return trailing ? normalizeLabel(trailing[1]!) : ''
  }, [canCreateLabel, text])

  const chipItems = useMemo(() => {
    const items: ChipItem[] = []
    if (canCreateLabel) {
      items.push({
        key: `new:${createLabelKey}`,
        label: createLabelKey,
        isNew: true,
      })
    }
    for (const label of visibleLabels) {
      items.push({ key: label, label })
    }
    return items
  }, [canCreateLabel, createLabelKey, visibleLabels])

  function applyChip(label: string) {
    const key = normalizeLabel(label)
    if (!key) return

    if (text === '' || text.endsWith(' ')) {
      setText(`${text}${key} `)
      return
    }

    const trailing = text.match(/(\S+)$/)
    const last = trailing?.[1]
    if (last && parseRupeesToPaise(last) === null) {
      setText(`${text.slice(0, text.length - last.length)}${key} `)
    } else {
      setText(`${text.trimEnd()} ${key} `)
    }
  }

  async function save(direction: TxDirection) {
    if (amountPaise === null || amountPaise <= 0) {
      Alert.alert(
        'Amount',
        'Include a positive amount, e.g. 500 travel or shopping 12.50',
      )
      return
    }
    const labels = [...new Set(entryLabels.map(normalizeLabel).filter(Boolean))]
    if (labels.length === 0) {
      Alert.alert('Labels', 'Add at least one label, e.g. 500 travel')
      return
    }

    const row: ManualTransaction = {
      id: newId(),
      amountPaise,
      direction,
      note: '',
      labels,
      createdAt: when.toISOString(),
    }

    const existing = await loadTransactions()
    await saveTransactions([row, ...existing])
    setAllLabels(await touchLabels(labels))
    setText('')
    setWhen(new Date())
    Keyboard.dismiss()
    setTimeout(() => inputRef.current?.focus(), 80)
    onSaved?.()
  }

  function openAndroidDateTime() {
    DateTimePickerAndroid.open({
      value: when,
      mode: 'date',
      display: 'default',
      onValueChange: (_event, selectedDate) => {
        const withDate = new Date(when)
        withDate.setFullYear(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          selectedDate.getDate(),
        )
        setWhen(withDate)
        DateTimePickerAndroid.open({
          value: withDate,
          mode: 'time',
          display: 'default',
          is24Hour: false,
          onValueChange: (_e, selectedTime) => {
            const next = new Date(withDate)
            next.setHours(
              selectedTime.getHours(),
              selectedTime.getMinutes(),
              0,
              0,
            )
            setWhen(next)
            inputRef.current?.focus()
          },
          onDismiss: () => {
            inputRef.current?.focus()
          },
        })
      },
      onDismiss: () => {
        inputRef.current?.focus()
      },
    })
  }

  function openDateTime() {
    Keyboard.dismiss()
    if (Platform.OS === 'android') {
      openAndroidDateTime()
    } else {
      setIosPickerOpen(true)
    }
  }

  function onIosValueChange(_event: DateTimePickerChangeEvent, date: Date) {
    setWhen(date)
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.screen}>
        <View style={styles.spacerTop} />

        <View style={styles.formCluster}>
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder="500 travel"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            keyboardType={
              Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'
            }
            autoFocus
            showSoftInputOnFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="done"
            blurOnSubmit={false}
          />

          <View style={styles.previewSlot} accessibilityLiveRegion="polite">
            <Text
              style={[styles.preview, !showPreview && styles.previewHidden]}
              numberOfLines={1}
            >
              {showPreview ? formatPaiseAsInr(amountPaise) : ' '}
            </Text>
          </View>

          {/*
            Row-wrap chip cloud (left→right, then down), centered.
            Fixed 3-row height; overflow scrolls vertically (no scrollbar).
            Soft gradient fades mark scroll edges when content overflows.
          */}
          <View
            style={styles.chipSlot}
            onLayout={(e: LayoutChangeEvent) => {
              chipViewportH.current = e.nativeEvent.layout.height
              updateChipFades()
            }}
          >
            <ScrollView
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.chipCloud}
              scrollEventThrottle={16}
              onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
                chipScrollY.current = e.nativeEvent.contentOffset.y
                updateChipFades()
              }}
              onContentSizeChange={(_w, h) => {
                chipContentH.current = h
                updateChipFades()
              }}
            >
              {chipItems.map((item) => {
                const on = !item.isNew && entryLabels.includes(item.label)
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => applyChip(item.label)}
                    style={[
                      styles.chip,
                      on && styles.chipOn,
                      item.isNew && styles.chipNew,
                    ]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {item.isNew ? `${item.label} (new)` : item.label}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>
            {chipCanScrollUp ? (
              <ChipEdgeFade edge="top" style={styles.chipFadeTop} />
            ) : null}
            {chipCanScrollDown ? (
              <ChipEdgeFade edge="bottom" style={styles.chipFadeBottom} />
            ) : null}
          </View>

          <Pressable onPress={openDateTime} style={styles.dateBtn}>
            <Text style={styles.dateBtnText}>
              {when.toLocaleString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </Pressable>

          {Platform.OS === 'ios' && iosPickerOpen ? (
            <View style={styles.iosPickerWrap}>
              <DateTimePicker
                value={when}
                mode="datetime"
                display="spinner"
                onValueChange={onIosValueChange}
              />
              <Pressable
                onPress={() => {
                  setIosPickerOpen(false)
                  inputRef.current?.focus()
                }}
                style={styles.dateDone}
              >
                <Text style={styles.dateDoneText}>Done</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.spacerBottom} />

        {/* Always fixed at bottom of the screen */}
        <View
          style={[
            styles.saveBar,
            { paddingBottom: Math.max(insets.bottom, space.md) },
          ]}
        >
          <Text style={styles.saveAs}>Save as</Text>
          <View style={styles.saveRow}>
            <Pressable
              onPress={() => void save('debit')}
              style={({ pressed }) => [
                styles.saveBtn,
                styles.expenseBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.saveBtnText}>Expense</Text>
            </Pressable>
            <Pressable
              onPress={() => void save('credit')}
              style={({ pressed }) => [
                styles.saveBtn,
                styles.incomeBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.saveBtnText}>Income</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    flex: 1,
    paddingHorizontal: space.lg,
  },
  spacerTop: {
    flex: 1,
    minHeight: space.md,
  },
  spacerBottom: {
    flex: 1.15,
    minHeight: space.md,
  },
  formCluster: {
    width: '100%',
    gap: space.md,
  },
  input: {
    width: '100%',
    fontSize: 40,
    fontWeight: '600',
    color: colors.text,
    letterSpacing: -0.5,
    textAlign: 'left',
    paddingVertical: space.sm,
    paddingHorizontal: 0,
  },
  previewSlot: {
    minHeight: 18,
    justifyContent: 'center',
    marginTop: -space.sm,
  },
  preview: {
    textAlign: 'left',
    fontSize: font.small,
    color: colors.primary,
    fontWeight: '600',
    lineHeight: 18,
  },
  previewHidden: {
    opacity: 0,
  },
  chipSlot: {
    height: CHIP_SLOT_HEIGHT,
    overflow: 'hidden',
  },
  /** Full-width wrap; min height fills the slot when few chips. */
  chipCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignContent: 'center',
    gap: space.sm,
    minHeight: CHIP_SLOT_HEIGHT,
    width: '100%',
  },
  chipFadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: CHIP_FADE_HEIGHT,
    zIndex: 1,
  },
  chipFadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: CHIP_FADE_HEIGHT,
    zIndex: 1,
  },
  chip: {
    height: CHIP_ROW_HEIGHT - 4,
    paddingHorizontal: space.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  chipNew: {
    borderStyle: 'dashed',
  },
  chipText: {
    fontSize: font.small,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextOn: {
    color: colors.primary,
  },
  dateBtn: {
    alignSelf: 'center',
    minHeight: touchMin,
    paddingHorizontal: space.lg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBtnText: {
    fontSize: font.body,
    color: colors.text,
    fontWeight: '500',
  },
  iosPickerWrap: {
    alignItems: 'center',
  },
  dateDone: {
    minHeight: touchMin,
    paddingHorizontal: space.sm,
    justifyContent: 'center',
  },
  dateDoneText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: font.body,
  },
  saveBar: {
    paddingTop: space.sm,
    gap: space.sm,
  },
  saveAs: {
    textAlign: 'center',
    fontSize: font.small,
    color: colors.textMuted,
  },
  saveRow: {
    flexDirection: 'row',
    gap: space.md,
  },
  saveBtn: {
    flex: 1,
    minHeight: touchMin + 8,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseBtn: {
    backgroundColor: colors.debit,
  },
  incomeBtn: {
    backgroundColor: colors.credit,
  },
  pressed: {
    opacity: 0.88,
  },
  saveBtnText: {
    color: '#fff',
    fontSize: font.body,
    fontWeight: '700',
  },
})
