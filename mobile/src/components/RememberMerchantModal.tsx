import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { FadeScaleModal } from './FadeScaleModal'
import { useThemedStyles } from '../ThemeContext'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { formatCategoryLabel } from '../format'
import { purposeLabel, purposeOf } from '../txnKind'
import type { ManualTransaction, TxDirection } from '../types'

type Props = {
  transaction: ManualTransaction | null
  merchantName: string
  direction: TxDirection | null
  applyToPast: boolean
  onApplyToPast: (value: boolean) => void
  saving: boolean
  onRemember: () => void
  onSaveOnly: () => void
  onClose: () => void
}

export function RememberMerchantModal({ transaction, merchantName, direction, applyToPast, onApplyToPast, saving, onRemember, onSaveOnly, onClose }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const values = transaction ? [
    ['Name', transaction.note || 'No name'],
    ['Category', transaction.category ? formatCategoryLabel(transaction.category, transaction.categoryEmoji) : 'Uncategorised'],
    ['Labels', transaction.labels.length ? transaction.labels.join(', ') : 'None'],
    ['Type', purposeLabel(purposeOf(transaction))],
    ['Ignored', transaction.ignored ? 'Yes' : 'No'],
  ] : []
  const payments = direction === 'credit' ? 'incoming payments from' : direction === 'debit' ? 'outgoing payments to' : 'payments with'
  return (
    <FadeScaleModal visible={transaction !== null} onRequestClose={() => { if (!saving) onClose() }} accessibilityLabel="Remember merchant selections">
      <View style={styles.card} accessibilityViewIsModal>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">Remember for this merchant?</Text>
          <Pressable onPress={onClose} disabled={saving} style={styles.close} accessibilityRole="button" accessibilityLabel="Keep editing transaction">
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </Pressable>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <Text style={styles.body}>Use these selections for future {payments} {merchantName}.</Text>
          <View style={styles.values}>
            {values.map(([name, value]) => (
              <View key={name} style={styles.valueRow}>
                <Text style={styles.valueName}>{name}</Text>
                <Text style={styles.value}>{value}</Text>
              </View>
            ))}
          </View>
          <Pressable onPress={() => onApplyToPast(!applyToPast)} disabled={saving}
            style={styles.checkboxRow} accessibilityRole="checkbox" accessibilityLabel="Apply to past transactions"
            accessibilityState={{ checked: applyToPast, disabled: saving }}>
            <Ionicons name={applyToPast ? 'checkbox' : 'square-outline'} size={24} color={applyToPast ? colors.primary : colors.textMuted} />
            <Text style={styles.checkboxText}>Apply to past transactions</Text>
          </Pressable>
          <Text style={styles.hint}>Past transactions keep their individual corrections. Remembering stays on this device.</Text>
        </ScrollView>
        <View style={styles.actions}>
          <Pressable onPress={onRemember} disabled={saving} style={[styles.primary, saving && styles.disabled]} accessibilityRole="button" accessibilityLabel="Remember and save" accessibilityState={{ disabled: saving }}>
            {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>Remember and save</Text>}
          </Pressable>
          <Pressable onPress={onSaveOnly} disabled={saving} style={styles.secondary} accessibilityRole="button" accessibilityLabel="Save only this transaction" accessibilityState={{ disabled: saving }}>
            <Text style={styles.secondaryText}>Save only this transaction</Text>
          </Pressable>
        </View>
      </View>
    </FadeScaleModal>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: { width: '100%', maxWidth: 480, maxHeight: '90%', alignSelf: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md },
    header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    title: { flex: 1, color: colors.text, fontSize: font.title, fontWeight: '700' },
    close: { minWidth: touchMin, minHeight: touchMin, alignItems: 'center', justifyContent: 'center' },
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { gap: space.md },
    body: { color: colors.textMuted, fontSize: font.body, lineHeight: 24 },
    values: { gap: space.sm },
    valueRow: { flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
    valueName: { width: 76, color: colors.textMuted, fontSize: font.body },
    value: { flex: 1, color: colors.text, fontSize: font.body, fontWeight: '600' },
    checkboxRow: { minHeight: touchMin, flexDirection: 'row', alignItems: 'center', gap: space.sm },
    checkboxText: { flex: 1, color: colors.text, fontSize: font.body, fontWeight: '600' },
    hint: { color: colors.textMuted, fontSize: font.small, lineHeight: 20 },
    actions: { gap: space.sm },
    primary: { minHeight: touchMin, backgroundColor: colors.primary, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', padding: space.sm },
    primaryText: { color: colors.onPrimary, fontSize: font.body, fontWeight: '700' },
    secondary: { minHeight: touchMin, alignItems: 'center', justifyContent: 'center', padding: space.sm },
    secondaryText: { color: colors.primary, fontSize: font.body, fontWeight: '600' },
    disabled: { opacity: 0.6 },
  })
}
