import { useCallback, useMemo, useState } from 'react'
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { loadAccountRecords, loadCategoryRecords, loadLabelRecords, loadSmsRules, saveUserSmsRules } from '../storage'
import type { AccountRecord } from '../db/accounts'
import { newId } from '../db/util'
import {
  clauseNeedsValue,
  clauseToRule,
  conditionsFor,
  IF_FIELDS,
  summarizeRule,
  THEN_FIELDS,
  type IfField,
  type RuleClause,
  type ThenField,
} from '../sms/ruleClause'
import type { SmsRule } from '../sms/smsRule'
import type { TxInstrument } from '../db/types'
import { font, radius, space, touchMin, type ThemeColors } from '../theme'
import { useThemedStyles } from '../ThemeContext'
import { useAndroidBackPress } from '../useAndroidBackPress'

type Props = { onBack: () => void }

type OpenMenu = 'if' | 'condition' | 'then' | 'ifValue' | 'thenValue' | null

const EMPTY_CLAUSE: RuleClause = {
  ifField: 'amount',
  condition: 'less',
  ifValue: '',
  thenField: 'category',
  thenValue: '',
}

const DIRECTION_VALUES = [
  { id: 'debit', label: 'Money out' },
  { id: 'credit', label: 'Money in' },
]

const INSTRUMENT_VALUES: { id: TxInstrument; label: string }[] = [
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'imps', label: 'IMPS' },
  { id: 'neft', label: 'NEFT' },
  { id: 'cash', label: 'Cash' },
]

function accountTitle(account: AccountRecord): string {
  return account.last4 ? `${account.name} · ${account.last4}` : account.name
}

/**
 * One rule is three choices: if, condition, then.
 * The first matching rule wins. Built-in merchant names run after this list.
 */
export function SmsRulesScreen({ onBack }: Props) {
  const { colors, styles } = useThemedStyles(makeStyles)
  const [rules, setRules] = useState<SmsRule[] | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [labels, setLabels] = useState<string[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [clause, setClause] = useState<RuleClause>(EMPTY_CLAUSE)
  const [open, setOpen] = useState<OpenMenu>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [nextRules, nextCategories, nextLabels, nextAccounts] = await Promise.all([
      loadSmsRules(),
      loadCategoryRecords(),
      loadLabelRecords(),
      loadAccountRecords(),
    ])
    setRules(nextRules)
    setCategories(nextCategories.map((category) => category.name))
    setLabels(nextLabels.map((label) => label.name))
    setAccounts(nextAccounts)
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  useAndroidBackPress(
    useCallback(() => {
      if (open) {
        setOpen(null)
        return true
      }
      if (formOpen) {
        setFormOpen(false)
        setError(null)
        return true
      }
      onBack()
      return true
    }, [formOpen, onBack, open]),
  )

  const accountNames = useMemo(
    () => new Map(accounts.map((account) => [account.id, accountTitle(account)])),
    [accounts],
  )

  const persist = useCallback(async (next: SmsRule[]) => {
    setRules(await saveUserSmsRules(next))
  }, [])

  const move = useCallback(
    (index: number, delta: number) => {
      if (!rules) return
      const target = index + delta
      if (target < 0 || target >= rules.length) return
      const next = rules.slice()
      const [item] = next.splice(index, 1)
      if (!item) return
      next.splice(target, 0, item)
      void persist(next)
    },
    [persist, rules],
  )

  const remove = useCallback(
    (rule: SmsRule) => {
      Alert.alert('Delete this rule?', summarizeRule(rule, accountNames), [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (!rules) return
            void persist(rules.filter((item) => item.id !== rule.id))
          },
        },
      ])
    },
    [accountNames, persist, rules],
  )

  const add = useCallback(() => {
    const built = clauseToRule(clause, newId())
    if ('error' in built) {
      setError(built.error)
      return
    }
    setError(null)
    setClause(EMPTY_CLAUSE)
    setOpen(null)
    setFormOpen(false)
    void persist([...(rules ?? []), built.rule])
  }, [clause, persist, rules])

  const setIfField = (ifField: IfField) => {
    const options = conditionsFor(ifField)
    setClause((current) => ({
      ...current,
      ifField,
      condition: options.some((option) => option.id === current.condition) ? current.condition : options[0]!.id,
      ifValue: '',
    }))
    setOpen(null)
  }

  const conditionOptions = conditionsFor(clause.ifField)
  const conditionLabel = conditionOptions.find((option) => option.id === clause.condition)?.label ?? conditionOptions[0]!.label
  const ifLabel = IF_FIELDS.find((option) => option.id === clause.ifField)?.label ?? 'Amount'
  const thenLabel = THEN_FIELDS.find((option) => option.id === clause.thenField)?.label ?? 'Category'

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to customize"
        >
          <Ionicons name="chevron-back" size={22} color={colors.primary} />
          <Text style={styles.backText}>Customize</Text>
        </Pressable>
        <Text style={styles.heading}>SMS rules</Text>
        <Text style={styles.subheading}>
          The first matching rule wins. Built-in names still apply after your list. The amount stays
          what the bank printed.
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {rules?.length === 0 ? (
          <Text style={styles.note}>No rules yet. A new bank text still uses the built-in names.</Text>
        ) : null}
        {rules?.map((rule, index) => (
          <View key={rule.id} style={styles.card}>
            <Text style={styles.cardTitle}>{summarizeRule(rule, accountNames)}</Text>
            <View style={styles.row}>
              <IconButton
                label="Move rule up"
                name="chevron-up"
                disabled={index === 0}
                color={index === 0 ? colors.border : colors.text}
                onPress={() => move(index, -1)}
              />
              <IconButton
                label="Move rule down"
                name="chevron-down"
                disabled={!rules || index === rules.length - 1}
                color={!rules || index === rules.length - 1 ? colors.border : colors.text}
                onPress={() => move(index, 1)}
              />
              <IconButton
                label="Delete rule"
                name="trash-outline"
                disabled={false}
                color={colors.danger}
                onPress={() => remove(rule)}
              />
            </View>
          </View>
        ))}

        {formOpen ? (
          <View style={styles.form}>
            <Dropdown
              label="If"
              value={ifLabel}
              open={open === 'if'}
              onToggle={() => setOpen(open === 'if' ? null : 'if')}
              options={IF_FIELDS}
              onSelect={setIfField}
            />
            <View style={styles.field}>
              <Text style={styles.label}>Condition</Text>
              <View style={styles.controls}>
                <View style={styles.control}>
                  <Dropdown
                    label="Condition"
                    hideLabel
                    value={conditionLabel}
                    open={open === 'condition'}
                    onToggle={() => setOpen(open === 'condition' ? null : 'condition')}
                    options={conditionOptions}
                    onSelect={(condition) => {
                      setClause({ ...clause, condition })
                      setOpen(null)
                    }}
                  />
                </View>
                <View style={styles.control}>
                  <ClauseValue
                    field={clause.ifField}
                    value={clause.ifValue}
                    open={open === 'ifValue'}
                    onToggle={() => setOpen(open === 'ifValue' ? null : 'ifValue')}
                    onChange={(ifValue) => setClause({ ...clause, ifValue })}
                  />
                </View>
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Then</Text>
              <View style={styles.controls}>
                <View style={styles.control}>
                  <Dropdown
                    label="Then"
                    hideLabel
                    value={thenLabel}
                    open={open === 'then'}
                    onToggle={() => setOpen(open === 'then' ? null : 'then')}
                    options={THEN_FIELDS}
                    onSelect={(thenField: ThenField) => {
                      setClause({ ...clause, thenField, thenValue: '' })
                      setOpen(null)
                    }}
                  />
                </View>
                {clauseNeedsValue(clause.thenField) ? (
                  <View style={styles.control}>
                    <ThenValue
                      field={clause.thenField}
                      value={clause.thenValue}
                      open={open === 'thenValue'}
                      accounts={accounts}
                      onToggle={() => setOpen(open === 'thenValue' ? null : 'thenValue')}
                      onChange={(thenValue) => setClause({ ...clause, thenValue })}
                    />
                  </View>
                ) : null}
              </View>
              <Suggestions
                names={clause.thenField === 'category' ? categories : clause.thenField === 'label' ? labels : []}
                selected={clause.thenValue}
                onSelect={(thenValue) => setClause({ ...clause, thenValue })}
              />
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable onPress={add} style={styles.primary} accessibilityRole="button" accessibilityLabel="Save rule">
              <Text style={styles.primaryText}>Save rule</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => {
              setError(null)
              setClause(EMPTY_CLAUSE)
              setOpen(null)
              setFormOpen(true)
            }}
            style={styles.primary}
            accessibilityRole="button"
            accessibilityLabel="Add an SMS rule"
          >
            <Text style={styles.primaryText}>Add a rule</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function ClauseValue({
  field,
  value,
  open,
  onToggle,
  onChange,
}: {
  field: IfField
  value: string
  open: boolean
  onToggle: () => void
  onChange: (value: string) => void
}) {
  if (field === 'direction') {
    return (
      <Dropdown
        label="Direction value"
        hideLabel
        value={DIRECTION_VALUES.find((option) => option.id === value)?.label ?? 'Choose'}
        open={open}
        onToggle={onToggle}
        options={DIRECTION_VALUES}
        onSelect={onChange}
      />
    )
  }
  if (field === 'instrument') {
    return (
      <Dropdown
        label="Instrument value"
        hideLabel
        value={INSTRUMENT_VALUES.find((option) => option.id === value)?.label ?? 'Choose'}
        open={open}
        onToggle={onToggle}
        options={INSTRUMENT_VALUES}
        onSelect={onChange}
      />
    )
  }
  const numeric = field === 'amount' || field === 'account'
  return (
    <TextValue
      label={field === 'amount' ? 'Amount in rupees' : field === 'account' ? 'Account ending' : 'Match text'}
      value={value}
      placeholder={placeholderFor(field)}
      keyboard={numeric ? (field === 'amount' ? 'decimal-pad' : 'number-pad') : 'default'}
      onChange={onChange}
    />
  )
}

function ThenValue({
  field,
  value,
  open,
  accounts,
  onToggle,
  onChange,
}: {
  field: ThenField
  value: string
  open: boolean
  accounts: readonly AccountRecord[]
  onToggle: () => void
  onChange: (value: string) => void
}) {
  if (field === 'account') {
    const options = accounts.map((account) => ({ id: account.id, label: accountTitle(account) }))
    const selected = options.find((option) => option.id === value)?.label ?? 'Choose'
    return (
      <Dropdown
        label="Account to use"
        hideLabel
        value={selected}
        open={open}
        onToggle={onToggle}
        options={options.length > 0 ? options : [{ id: '', label: 'No accounts yet' }]}
        onSelect={(id) => {
          if (id) onChange(id)
        }}
      />
    )
  }
  return (
    <TextValue
      label={field === 'category' ? 'Category' : field === 'label' ? 'Label' : 'Name to show'}
      value={value}
      placeholder={field === 'category' ? 'groceries' : field === 'label' ? 'swiggy' : 'BigBasket'}
      keyboard="default"
      onChange={onChange}
    />
  )
}

function Suggestions({
  names,
  selected,
  onSelect,
}: {
  names: readonly string[]
  selected: string
  onSelect: (name: string) => void
}) {
  const { styles } = useThemedStyles(makeStyles)
  if (names.length === 0) return null
  return (
    <View style={styles.suggestions}>
      {names.slice(0, 6).map((name) => (
        <Pressable
          key={name}
          onPress={() => onSelect(name)}
          accessibilityRole="button"
          accessibilityLabel={`Use ${name}`}
        >
          <Suggestion name={name} selected={selected === name} />
        </Pressable>
      ))}
    </View>
  )
}

function Suggestion({ name, selected }: { name: string; selected: boolean }) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <View style={[styles.chip, selected && styles.chipOn]}>
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{name}</Text>
    </View>
  )
}

function placeholderFor(field: IfField): string {
  if (field === 'amount') return '100'
  if (field === 'merchant') return 'bundl technologies'
  if (field === 'description') return 'APOLLO'
  if (field === 'account') return '1111'
  return 'HDFC'
}

function TextValue({
  label,
  value,
  placeholder,
  keyboard,
  onChange,
}: {
  label: string
  value: string
  placeholder: string
  keyboard: 'default' | 'decimal-pad' | 'number-pad'
  onChange: (value: string) => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      style={styles.input}
      keyboardType={keyboard}
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={label}
    />
  )
}

function Dropdown<T extends string>({
  label,
  hideLabel = false,
  value,
  open,
  onToggle,
  options,
  onSelect,
}: {
  label: string
  hideLabel?: boolean
  value: string
  open: boolean
  onToggle: () => void
  options: readonly { id: T; label: string }[]
  onSelect: (id: T) => void
}) {
  const { colors, styles } = useThemedStyles(makeStyles)
  return (
    <View style={styles.field}>
      {hideLabel ? null : <Text style={styles.label}>{label}</Text>}
      <Pressable
        onPress={onToggle}
        style={styles.input}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}, ${value}`}
      >
        <View style={styles.dropdownRow}>
          <Text style={styles.dropdownValue}>{value}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </View>
      </Pressable>
      {open ? (
        <View style={styles.menu}>
          {options.map((option) => (
            <Pressable
              key={option.id}
              onPress={() => onSelect(option.id)}
              style={styles.menuItem}
              accessibilityRole="button"
              accessibilityLabel={option.label}
            >
              <Text style={[styles.menuText, option.label === value && styles.menuTextOn]}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function IconButton({
  label,
  name,
  disabled,
  color,
  onPress,
}: {
  label: string
  name: 'chevron-up' | 'chevron-down' | 'trash-outline'
  disabled: boolean
  color: string
  onPress: () => void
}) {
  const { styles } = useThemedStyles(makeStyles)
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={styles.iconBtn}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={name} size={name === 'trash-outline' ? 18 : 20} color={color} />
    </Pressable>
  )
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: space.lg,
      paddingTop: space.sm,
      paddingBottom: space.lg,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: space.xs,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      minHeight: touchMin - 8,
      marginLeft: -space.sm,
      paddingRight: space.sm,
    },
    backText: { fontSize: font.body, color: colors.primary, fontWeight: '600' },
    heading: { fontSize: font.title, fontWeight: '700', color: colors.text },
    subheading: { fontSize: font.small, color: colors.textMuted, lineHeight: 18 },
    scroll: { padding: space.lg, gap: space.md, paddingBottom: space.xl },
    note: { fontSize: font.small, color: colors.textMuted, lineHeight: 20 },
    card: {
      padding: space.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.sm,
    },
    cardTitle: { fontSize: font.body, color: colors.text, fontWeight: '600' },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    iconBtn: { minWidth: touchMin, minHeight: touchMin, alignItems: 'center', justifyContent: 'center' },
    form: {
      padding: space.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: space.md,
    },
    controls: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
    control: { flex: 1 },
    suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
    field: { gap: space.xs },
    label: { fontSize: font.small, fontWeight: '600', color: colors.text },
    input: {
      height: touchMin,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: space.md,
      paddingVertical: 0,
      color: colors.text,
      backgroundColor: colors.background,
      fontSize: font.body,
      justifyContent: 'center',
      textAlignVertical: 'center',
    },
    dropdownRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
    dropdownValue: { flex: 1, fontSize: font.body, color: colors.text },
    menu: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    menuItem: { minHeight: touchMin, justifyContent: 'center', paddingHorizontal: space.md },
    menuText: { fontSize: font.body, color: colors.text },
    menuTextOn: { color: colors.primary, fontWeight: '600' },
    chip: {
      paddingHorizontal: space.md,
      paddingVertical: space.xs,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      minHeight: 32,
      justifyContent: 'center',
    },
    chipOn: { backgroundColor: colors.primaryMuted },
    chipText: { fontSize: font.small, color: colors.text },
    chipTextOn: { color: colors.primary, fontWeight: '600' },
    error: { fontSize: font.small, color: colors.danger },
    primary: {
      minHeight: touchMin,
      borderRadius: radius.lg,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { color: colors.onPrimary, fontSize: font.body, fontWeight: '600' },
  })
}
