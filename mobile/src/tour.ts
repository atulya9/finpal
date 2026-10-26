/** Spotlight tours opened from Customize → Tours. */

export type TourId =
  | 'getting-started'
  | 'getting-started-sms'
  | 'getting-started-sms-intro'
  | 'getting-started-sms-done'
  | 'logging'
  | 'accounts'
  | 'budgets'
  | 'transfers'
  | 'labels'

export type TourPlace =
  | { tab: 'Add' }
  | { tab: 'Activity' }
  | {
      tab: 'Settings'
      screen:
        | 'SettingsHome'
        | 'Accounts'
        | 'Budgets'
        | 'Labels'
        | 'Tours'
        | 'AccountEditor'
        | 'BudgetEditor'
    }

export type TourStep = {
  body: string
  place: TourPlace
  /** View registered with TourAnchor. Omit when the whole screen is the lesson. */
  anchor?: string
  /** Entry switches to this purpose while the step is showing. */
  ensure?: 'spend' | 'income' | 'transfer'
  /** Next waits for the user to do this. The step has no Next button. */
  advanceOn?: TourEvent
  /** On `entry-amount`: what Add fills in when Next leaves the field empty. */
  example?: string
}

/** Things a user does that a waiting step listens for. */
export type TourEvent = 'transaction-saved' | 'review-opened' | 'review-confirmed'

export type Tour = {
  id: TourId
  title: string
  /** One line on the tours list. */
  summary: string
  steps: TourStep[]
}

export const TOURS: Record<TourId, Tour> = {
  'getting-started': {
    id: 'getting-started',
    title: 'Getting started',
    summary: 'Log your first spend, then find it on Activity.',
    steps: [
      {
        place: { tab: 'Add' },
        anchor: 'entry-amount',
        example: '500 coffee .food',
        body: 'Type 500 coffee .food. That is the amount, a note, and a category after the dot.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-save',
        advanceOn: 'transaction-saved',
        body: 'Tap the button to save it.',
      },
      {
        place: { tab: 'Activity' },
        anchor: 'activity-month',
        body: 'Saved. It is on Activity now and counts in this month\'s spending.',
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  'getting-started-sms-intro': {
    id: 'getting-started-sms-intro',
    title: 'Getting started',
    summary: 'Find your way around Activity while your bank texts are read.',
    steps: [
      {
        place: { tab: 'Activity' },
        anchor: 'scan-strip',
        body: 'Your bank texts are read here, at the top. It can take a minute, and the app stays usable. When it finishes, this shows what was added.',
      },
      {
        place: { tab: 'Activity' },
        anchor: 'activity-month',
        body: 'Activity shows one month at a time: what came in and what went out. The arrows move between months.',
      },
      {
        place: { tab: 'Activity' },
        anchor: 'activity-search',
        body: 'Search here, or open filters for a category, account, or label.',
      },
    ],
  },
  'getting-started-sms-done': {
    id: 'getting-started-sms-done',
    title: 'Getting started',
    summary: 'Your bank texts are in, with nothing to check.',
    steps: [
      {
        place: { tab: 'Activity' },
        anchor: 'activity-month',
        body: 'Your bank texts are in, and none need a check. They already count in this month\'s totals.',
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  'getting-started-sms': {
    id: 'getting-started-sms',
    title: 'Getting started',
    summary: 'Check one bank text, then find it on Activity.',
    steps: [
      {
        place: { tab: 'Activity' },
        anchor: 'activity-review',
        advanceOn: 'review-opened',
        body: 'Your bank texts are in. Tap here to see the ones that need a quick check.',
      },
      {
        place: { tab: 'Activity' },
        advanceOn: 'review-confirmed',
        body: 'Open one, fix the name or category if needed, and confirm it.',
      },
      {
        place: { tab: 'Activity' },
        anchor: 'activity-month',
        body: 'Nice. Confirmed texts count in this month\'s totals, like anything you type.',
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  logging: {
    id: 'logging',
    title: 'Logging',
    summary:
      'Type an amount and a note, like 500 coffee. Tap a category, or type .food.',
    steps: [
      {
        place: { tab: 'Add' },
        anchor: 'entry-purpose',
        body: 'Choose Expense, Income, or Transfer.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-amount',
        example: '500 coffee',
        body: 'Type an amount, then a note. For example, 500 coffee.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-category',
        body: 'Tap a category, or type .food in the field.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-save',
        body: 'Tap the button at the bottom when it looks right.',
      },
    ],
  },
  accounts: {
    id: 'accounts',
    title: 'Accounts',
    summary: 'Cash is already there. Add a bank, card, or UPI app, then pick it when you log.',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Accounts' },
        anchor: 'accounts-add',
        body: 'Tap New account to add a bank, card, or UPI app. Cash is already in the list.',
      },
      {
        place: { tab: 'Settings', screen: 'AccountEditor' },
        anchor: 'account-type',
        body: 'Choose Cash, Bank, Card, Wallet, or Other.',
      },
      {
        place: { tab: 'Settings', screen: 'AccountEditor' },
        anchor: 'account-who',
        body: 'Pick it from the list, or type a name.',
      },
      {
        place: { tab: 'Settings', screen: 'AccountEditor' },
        anchor: 'account-save',
        body: 'Tap Add account.',
      },
      {
        place: { tab: 'Settings', screen: 'Accounts' },
        body: 'New accounts show up in this list.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-accounts',
        ensure: 'spend',
        body: 'Pick an account when you log. You can leave it unset.',
      },
    ],
  },
  budgets: {
    id: 'budgets',
    title: 'Budgets',
    summary: 'A cap for categories, accounts or labels over a date range. Pin budgets to show them on Activity.',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Budgets' },
        anchor: 'budgets-add',
        body: 'Tap New budget. A budget caps some categories, accounts or labels, or all spending, between two dates.',
      },
      {
        place: { tab: 'Settings', screen: 'BudgetEditor' },
        anchor: 'budget-amount',
        body: 'Type the amount for this budget.',
      },
      {
        place: { tab: 'Settings', screen: 'BudgetEditor' },
        anchor: 'budget-category',
        body: 'Pick categories, or leave All categories for all spending.',
      },
      {
        place: { tab: 'Settings', screen: 'BudgetEditor' },
        anchor: 'budget-save',
        body: 'Tap Add budget. It repeats each month until you turn that off.',
      },
      {
        place: { tab: 'Settings', screen: 'Budgets' },
        anchor: 'budgets-list',
        body: 'Hold the handle and drag a budget up. Pinned budgets show on Activity.',
      },
    ],
  },
  transfers: {
    id: 'transfers',
    title: 'Transfers',
    summary:
      'Moves money between two accounts. Not a spend, income, or part of a budget.',
    steps: [
      {
        place: { tab: 'Add' },
        anchor: 'entry-purpose',
        body: 'Tap Transfer. This moves money between two accounts.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-amount',
        ensure: 'transfer',
        body: 'Type the amount to move. A note is optional.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-accounts',
        ensure: 'transfer',
        body: 'Choose the account it leaves, then the account it enters.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-save',
        ensure: 'transfer',
        body: 'Save. A transfer is not a spend, income, or part of a budget.',
      },
    ],
  },
  labels: {
    id: 'labels',
    title: 'Labels',
    summary:
      'An extra tag, such as reimbursable. One category, any number of labels.',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Labels' },
        anchor: 'labels-add',
        body: 'Tap New label. A label is an extra tag, such as reimbursable.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-labels',
        ensure: 'spend',
        body: 'Tap a label when you log. A transaction has one category and any number of labels.',
      },
    ],
  },
}

/** Tours list order. The SMS Getting started runs only after the first inbox read. */
export const TOUR_ORDER: TourId[] = [
  'getting-started',
  'logging',
  'accounts',
  'budgets',
  'transfers',
  'labels',
]

export function tourPlaceKey(place: TourPlace): string {
  if (place.tab === 'Settings') return `Settings:${place.screen}`
  if (place.tab === 'Activity') return 'Activity:ActivityHome'
  return 'Add'
}

export type TourNavState = {
  index?: number
  routes: { name: string; state?: TourNavState }[]
}

/** Tab + nested screen the user is actually on. */
export function currentPlaceKey(state: TourNavState | undefined): string | null {
  if (!state || state.routes.length === 0) return null
  const route = state.routes[state.index ?? 0]
  if (!route) return null
  if (route.name === 'Add') return 'Add'
  if (route.name !== 'Activity' && route.name !== 'Settings') return route.name
  const nested = route.state
  if (!nested || nested.routes.length === 0) {
    return route.name === 'Activity'
      ? 'Activity:ActivityHome'
      : 'Settings:SettingsHome'
  }
  const child = nested.routes[nested.index ?? 0]
  if (!child) return null
  return `${route.name}:${child.name}`
}

/**
 * First later step on `routeKey`. Used when the user opens or closes a
 * create form themselves. Never rewinds, so Back is not undone.
 */
export function tourIndexForRoute(
  steps: readonly TourStep[],
  index: number,
  routeKey: string,
): number | null {
  const current = steps[index]
  if (!current || tourPlaceKey(current.place) === routeKey) return null
  for (let i = index + 1; i < steps.length; i++) {
    if (tourPlaceKey(steps[i].place) === routeKey) return i
  }
  return null
}

export function stepAfter(
  index: number,
  count: number,
  direction: 'next' | 'back',
): { index: number } | { end: true } | { exit: true } {
  if (direction === 'next') {
    if (index + 1 >= count) return { end: true }
    return { index: index + 1 }
  }
  if (index <= 0) return { exit: true }
  return { index: index - 1 }
}

/** The user did `event`. True when the showing step was waiting for it. */
export function advancesOn(step: TourStep | null | undefined, event: TourEvent): boolean {
  return step?.advanceOn != null && step.advanceOn === event
}

/**
 * Where `event` moves the tour: past the first step from `index` on that waits
 * for it, so saving early (the keyboard's go key on the typing step) still lands
 * on the step after the save. Null when no step from here waits for it.
 */
export function indexAfterEvent(
  steps: readonly TourStep[],
  index: number,
  event: TourEvent,
): { index: number } | { end: true } | null {
  for (let i = index; i < steps.length; i++) {
    if (!advancesOn(steps[i], event)) continue
    return i + 1 < steps.length ? { index: i + 1 } : { end: true }
  }
  return null
}

/** Auto-run once after onboarding. Closing one stays where the user is. */
export function isGettingStarted(id: TourId): boolean {
  return id.startsWith('getting-started')
}

/** A waiting step with no spotlight leaves the screen usable under the card. */
export function stepBlocksScreen(step: TourStep): boolean {
  return !(step.advanceOn && !step.anchor)
}
