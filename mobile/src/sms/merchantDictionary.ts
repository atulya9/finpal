import type { SmsRule } from './smsRule'
import { MERCHANT_CATALOG } from './merchantCatalog'

/**
 * Shipped rename rules. The shape is the same as a user rule.
 * Fragments are matched as whole words after legal suffixes are removed.
 * A handle such as `swiggy` matches the part before `@`.
 */
export const LEGACY_MERCHANT_RULES: readonly SmsRule[] = [
  {
    id: 'shipped.bigbasket',
    source: 'shipped',
    when: { merchantContains: ['innovative retail', 'bigbasket'] },
    then: { action: 'label', merchant: 'BigBasket', category: 'groceries' },
  },
  {
    id: 'shipped.nykaa',
    source: 'shipped',
    when: { merchantContains: ['fsn e-commerce', 'fsn ecommerce', 'fsn brands', 'nykaa'] },
    then: { action: 'label', merchant: 'Nykaa', category: 'shopping' },
  },
  {
    id: 'shipped.swiggy',
    source: 'shipped',
    when: { merchantContains: ['bundl technologies', 'swiggy'] },
    then: { action: 'label', merchant: 'Swiggy', category: 'food' },
  },
  {
    id: 'shipped.zomato',
    source: 'shipped',
    when: { merchantContains: ['zomato'] },
    then: { action: 'label', merchant: 'Zomato', category: 'food' },
  },
  {
    id: 'shipped.blinkit',
    source: 'shipped',
    when: { merchantContains: ['blink commerce', 'blinkit', 'grofers'] },
    then: { action: 'label', merchant: 'Blinkit', category: 'groceries' },
  },
  {
    id: 'shipped.uber',
    source: 'shipped',
    when: { merchantContains: ['uber india', 'uber'] },
    then: { action: 'label', merchant: 'Uber', category: 'travel' },
  },
  {
    id: 'shipped.ola',
    source: 'shipped',
    when: { merchantContains: ['ani technologies', 'olacabs', 'ola'] },
    then: { action: 'label', merchant: 'Ola', category: 'travel' },
  },
  {
    id: 'shipped.flipkart',
    source: 'shipped',
    when: { merchantContains: ['flipkart'] },
    then: { action: 'label', merchant: 'Flipkart', category: 'shopping' },
  },
  {
    id: 'shipped.irctc',
    source: 'shipped',
    when: { merchantContains: ['irctc'] },
    then: { action: 'label', merchant: 'IRCTC', category: 'travel' },
  },
]

/** Compatibility view for rule tooling; merchant identity resolution uses typed aliases. */
export const SHIPPED_MERCHANT_RULES: readonly SmsRule[] = MERCHANT_CATALOG.map(merchant => ({
  id: `shipped.${merchant.id.replace('merchant:', '')}`,
  source: 'shipped',
  when: { merchantContains: merchant.aliases.map(alias => alias.value) },
  then: { action: 'label', merchant: merchant.name, ...(merchant.category ? { category: merchant.category } : {}) },
}))
