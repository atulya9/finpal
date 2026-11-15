import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import {
  conceptsForTaxYear,
  shiftTaxYear,
  taxYearOfDate,
  type HandoffInclude,
  type TaxYear,
} from '@finpal/shared'
import { DEFAULT_HANDOFF_OPTIONS } from '../handoff/build'
import {
  cleanupHandoffFiles,
  exportHandoffFile,
  shareHandoffFile,
  type HandoffExport,
} from '../handoff/device'
import { font, radius, space, type ThemeColors } from '../theme'
import { BackButton, Button, Card, SegmentedControl } from '../ui'
import { useThemedStyles } from '../ThemeContext'
import { useToast } from '../ToastContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = {
  onBack: () => void
}

const INCLUDE_OPTIONS: readonly { value: HandoffInclude; title: string; body: string }[] = [
  {
    value: 'totals',
    title: 'Totals only',
    body: 'Each tax concept’s total and manual amount, and your tax profile. No transactions.',
  },
  {
    value: 'transactions',
    title: 'Include transactions',
    body: 'Also the transactions behind each total: date, amount, merchant, category, labels and account name.',
  },
]

/** `2026-27` → `2026–27`, as body copy writes tax years. */
function yearLabel(year: TaxYear): string {
  return year.replace('-', '–')
}

/** The current tax year, and the previous one while it still has a concept list. */
function exportYears(now: Date): TaxYear[] {
  const current = taxYearOfDate(now)
  const previous = shiftTaxYear(current, -1)
  return conceptsForTaxYear(previous).length > 0 ? [current, previous] : [current]
}

export function HandoffScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const toast = useToast()
  const [years] = useState(() => exportYears(new Date()))
  const [taxYear, setTaxYear] = useState<TaxYear>(years[0]!)
  const [include, setInclude] = useState<HandoffInclude>(DEFAULT_HANDOFF_OPTIONS.include)
  const [monthlySpend, setMonthlySpend] = useState(DEFAULT_HANDOFF_OPTIONS.monthlySpend)
  const [busy, setBusy] = useState<'export' | 'share' | null>(null)
  const [result, setResult] = useState<HandoffExport | null>(null)

  useAndroidBackPress(
    useCallback(() => {
      onBack()
      return true
    }, [onBack]),
  )

  // Clear files left by an earlier visit. Not on unmount: on Android the receiving app may
  // still be reading the shared file after the share sheet closes. Each export also clears
  // the cache before writing, so at most one file is ever kept.
  useEffect(() => {
    cleanupHandoffFiles()
  }, [])

  const reset = useCallback(() => setResult(null), [])

  const onExport = useCallback(async () => {
    if (busy) return
    setBusy('export')
    try {
      const exported = await exportHandoffFile(taxYear, {
        include,
        monthlySpend: include === 'transactions' && monthlySpend,
      })
      setResult(exported)
    } catch {
      toast.show({ message: 'Could not make the file. Try again.', durationMs: 3000 })
    } finally {
      setBusy(null)
    }
  }, [busy, include, monthlySpend, taxYear, toast])

  const onShare = useCallback(async () => {
    if (!result || busy) return
    setBusy('share')
    try {
      await shareHandoffFile(result.uri)
    } catch {
      toast.show({ message: 'Could not open the share sheet.', durationMs: 3000 })
    } finally {
      setBusy(null)
    }
  }, [busy, result, toast])

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <BackButton label="Customize" onPress={onBack} />
        <Text style={styles.heading}>Send to finpal.site</Text>
      </View>

      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        <Text style={styles.lead}>
          Make a file for the import page on finpal.site, then open it there on a computer. The file
          goes only where you send it; it never passes through a Finpal server.
        </Text>

        {result ? (
          <>
            <Card style={styles.block}>
              <Text style={styles.cardTitle}>{result.name}</Text>
              <Text style={styles.cardBody}>
                Tax year {yearLabel(taxYear)} ·{' '}
                {include === 'transactions'
                  ? `${result.transactionCount} transaction${result.transactionCount === 1 ? '' : 's'}`
                  : 'totals only'}
              </Text>
              <Button
                label="Share file"
                icon="share-outline"
                onPress={() => void onShare()}
                disabled={busy !== null}
                style={styles.action}
              />
            </Card>
            <View style={styles.warning} accessibilityRole="text">
              <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
              <Text style={styles.warningText}>
                The file is not locked: anyone with a copy can read it. After importing, delete it
                from wherever you sent or saved it.
              </Text>
            </View>
            <Button
              label="Make a new file"
              variant="text"
              onPress={reset}
              disabled={busy !== null}
              style={styles.again}
            />
          </>
        ) : (
          <>
            {years.length > 1 ? (
              <View style={styles.block}>
                <Text style={styles.sectionLabel}>Tax year</Text>
                <SegmentedControl
                  options={years.map((year) => ({ value: year, label: yearLabel(year) }))}
                  value={taxYear}
                  onChange={setTaxYear}
                />
              </View>
            ) : (
              <Text style={[styles.sectionLabel, styles.block]}>Tax year {yearLabel(taxYear)}</Text>
            )}

            <View
              style={styles.block}
              accessibilityRole="radiogroup"
              accessibilityLabel="What to include"
            >
              {INCLUDE_OPTIONS.map((option) => {
                const on = option.value === include
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setInclude(option.value)}
                    disabled={busy !== null}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: busy !== null }}
                    accessibilityLabel={option.title}
                    accessibilityHint={option.body}
                  >
                    <Card style={[styles.option, on && styles.optionOn]}>
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={22}
                        color={on ? colors.primary : colors.textMuted}
                      />
                      <View style={styles.copy}>
                        <Text style={styles.cardTitle}>{option.title}</Text>
                        <Text style={styles.cardBody}>{option.body}</Text>
                      </View>
                    </Card>
                  </Pressable>
                )
              })}
            </View>

            {include === 'transactions' ? (
              <Card style={[styles.block, styles.row]}>
                <View style={styles.copy}>
                  <Text style={styles.cardTitle}>Monthly spending</Text>
                  <Text style={styles.cardBody}>
                    Total spend for each month, for the FIRE calculator.
                  </Text>
                </View>
                <Switch
                  value={monthlySpend}
                  onValueChange={setMonthlySpend}
                  disabled={busy !== null}
                  trackColor={{ false: colors.segmentTrack, true: colors.primary }}
                  thumbColor={monthlySpend ? colors.onPrimary : colors.knob}
                  ios_backgroundColor={colors.segmentTrack}
                  accessibilityLabel={`Monthly spending, ${monthlySpend ? 'on' : 'off'}`}
                />
              </Card>
            ) : null}

            <Text style={[styles.note, styles.block]}>
              Never included: bank texts, UPI references, account numbers, balances or transaction
              notes.
            </Text>

            <Button
              label={busy === 'export' ? 'Making the file…' : 'Make file'}
              onPress={() => void onExport()}
              disabled={busy !== null}
              style={styles.action}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    fill: { flex: 1 },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl },
    lead: {
      marginTop: space.lg,
      fontSize: font.small,
      lineHeight: 20,
      color: colors.textMuted,
    },
    block: { marginTop: space.lg, gap: space.sm },
    sectionLabel: {
      fontSize: font.caption,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.textMuted,
    },
    option: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
    optionOn: { borderColor: colors.primary, borderWidth: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
    copy: { flex: 1, gap: space.xs },
    cardTitle: { fontSize: font.body, fontWeight: '600', color: colors.text },
    cardBody: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    note: { fontSize: font.small, lineHeight: 20, color: colors.textMuted },
    action: { marginTop: space.lg },
    again: { marginTop: space.md, alignSelf: 'center' },
    warning: {
      marginTop: space.lg,
      flexDirection: 'row',
      gap: space.sm,
      padding: space.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceMuted,
    },
    warningText: { flex: 1, fontSize: font.small, lineHeight: 20, color: colors.text },
  })
}
