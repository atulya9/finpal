/** Spotlight tours opened from Customize → Tours. */

export type TourSectionId = 'start' | 'track' | 'organize' | 'data'

export const TOUR_SECTIONS: { id: TourSectionId; title: string }[] = [
  { id: 'start', title: 'Getting started' },
  { id: 'track', title: 'Track spending' },
  { id: 'organize', title: 'Organize your money' },
  { id: 'data', title: 'Your data' },
]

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
        | 'Categories'
        | 'Backup'
        | 'Tours'
        | 'AccountEditor'
        | 'BudgetEditor'
        | 'Recurring'
        | 'RecurringEditor'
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

type TourDef = {
  title: string
  summary: string
  section: TourSectionId
  /** Order within the section. */
  order: number
  /** Bump when the steps change enough that someone who finished it should see Updated. */
  version: number
  /** False hides it from Customize → Tours. The SMS Getting started runs on its own. */
  listed?: boolean
  /** `sms: true` only with SMS access on. `sms: false` only with it off. */
  requires?: { sms?: boolean }
  /** Next tour in the same section. */
  next?: string
  /** Place key (`tourPlaceKey`) where a first-visit hint offers this tour. */
  hint?: string
  steps: readonly TourStep[]
}

const TOUR_DEFS = {
  'getting-started': {
    title: 'Getting started',
    summary: 'Log your first spend, then find it on Activity.',
    section: 'start',
    order: 1,
    version: 1,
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
        body: "Saved. It is on Activity now and counts in this month's spending.",
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  'getting-started-sms-intro': {
    title: 'Getting started',
    summary: 'Find your way around Activity while your bank texts are read.',
    section: 'start',
    order: 3,
    version: 1,
    // Bank-text onboarding runs these on its own.
    listed: false,
    requires: { sms: true },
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
    title: 'Getting started',
    summary: 'Your bank texts are in, with nothing to check.',
    section: 'start',
    order: 4,
    version: 1,
    // Bank-text onboarding runs these on its own.
    listed: false,
    requires: { sms: true },
    steps: [
      {
        place: { tab: 'Activity' },
        anchor: 'activity-month',
        body: "Your bank texts are in, and none need a check. They already count in this month's totals.",
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  'getting-started-sms': {
    title: 'Getting started',
    summary: 'Check one bank text, then find it on Activity.',
    section: 'start',
    order: 2,
    version: 1,
    // The list shows the manual Getting started once. This one auto-runs after the inbox read.
    listed: false,
    requires: { sms: true },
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
        body: "Nice. Confirmed texts count in this month's totals, like anything you type.",
      },
      {
        place: { tab: 'Settings', screen: 'SettingsHome' },
        anchor: 'settings-tours',
        body: 'More short tours are in Customize → Tours: budgets, accounts, labels, and more.',
      },
    ],
  },
  logging: {
    title: 'Log cash fast',
    summary: 'Type an amount and a note, pick Cash, and save.',
    section: 'track',
    order: 1,
    version: 1,
    steps: [
      {
        place: { tab: 'Add' },
        anchor: 'entry-amount',
        example: '80 tea',
        body: 'Type an amount and a note, like 80 tea.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-accounts',
        ensure: 'spend',
        body: 'Pick Cash. It is already in the list.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-save',
        ensure: 'spend',
        advanceOn: 'transaction-saved',
        body: 'Tap the button to save it.',
      },
    ],
  },
  // TODO(#132): Review your bank texts. It needs the transaction editor.
  totals: {
    title: 'Keep totals right',
    summary: 'Move money between two accounts. Ignored rows stay out of the totals.',
    section: 'track',
    order: 2,
    version: 1,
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
      {
        place: { tab: 'Activity' },
        body: 'Ignored rows stay muted in this list. They are left out of the totals, and so is a transfer.',
      },
    ],
  },
  accounts: {
    title: 'Accounts',
    summary: 'Cash is already there. Add a bank, card, or UPI app, then pick it when you log.',
    section: 'organize',
    order: 1,
    version: 1,
    next: 'categories',
    hint: 'Settings:Accounts',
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
  categories: {
    title: 'Categories',
    summary: 'Group spends, like Food or Rent. Pick one when you log.',
    section: 'organize',
    order: 2,
    version: 1,
    next: 'labels',
    hint: 'Settings:Categories',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Categories' },
        anchor: 'categories-add',
        body: 'Tap New category to add one, like Food or Rent. Come back here, then tap Next.',
      },
      {
        place: { tab: 'Settings', screen: 'Categories' },
        body: 'New categories show up in this list. Drag a row to change the order when you pick.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-category',
        ensure: 'spend',
        body: 'Tap a category when you log, or type .food in the amount. A transaction has one.',
      },
    ],
  },
  labels: {
    title: 'Labels',
    summary: 'An extra tag, such as reimbursable. One category, any number of labels.',
    section: 'organize',
    order: 3,
    version: 1,
    next: 'budgets',
    hint: 'Settings:Labels',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Labels' },
        anchor: 'labels-add',
        body: 'Tap New label. A label is an extra tag, such as reimbursable.',
      },
      {
        place: { tab: 'Settings', screen: 'Labels' },
        body: 'New labels show up in this list. Rename or delete them here.',
      },
      {
        place: { tab: 'Add' },
        anchor: 'entry-labels',
        ensure: 'spend',
        body: 'Tap a label when you log. A transaction has one category and any number of labels.',
      },
    ],
  },
  budgets: {
    title: 'Budgets',
    summary:
      'A cap for categories, accounts or labels over a date range. Pin budgets to show them on Activity.',
    section: 'organize',
    order: 4,
    version: 1,
    hint: 'Settings:Budgets',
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
  recurring: {
    title: 'Recurring',
    summary: 'Track rent, subscriptions, EMIs and SIPs, with a reminder before each is due.',
    section: 'organize',
    order: 5,
    version: 1,
    hint: 'Settings:Recurring',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Recurring' },
        anchor: 'recurring-new',
        body: 'Tap New recurring. Bills Finpal spots in your bank texts also show here; Confirm tracks one.',
      },
      {
        place: { tab: 'Settings', screen: 'RecurringEditor' },
        anchor: 'recurring-remind',
        body: 'Pick when to be reminded. Once Finpal sees the payment, it skips the reminder.',
      },
      {
        place: { tab: 'Settings', screen: 'RecurringEditor' },
        anchor: 'recurring-save',
        body: 'Tap Add recurring. Payments that match fill it in on their own.',
      },
    ],
  },
  backup: {
    title: 'Backup',
    summary: 'Save a copy on Google Drive or this phone. Nothing else leaves.',
    section: 'data',
    order: 1,
    version: 1,
    hint: 'Settings:Backup',
    steps: [
      {
        place: { tab: 'Settings', screen: 'Backup' },
        anchor: 'backup-location',
        body: 'Choose Google Drive or this phone. That is where the copy is saved.',
      },
      {
        place: { tab: 'Settings', screen: 'Backup' },
        anchor: 'backup-now',
        body: 'Tap Back up now. It copies the whole ledger.',
      },
      {
        place: { tab: 'Settings', screen: 'Backup' },
        body: 'Backups stay where you choose. Nothing else leaves the phone.',
      },
    ],
  },
} as const satisfies Record<string, TourDef>

export type TourId = keyof typeof TOUR_DEFS

export type Tour = {
  id: TourId
  title: string
  summary: string
  section: TourSectionId
  order: number
  version: number
  listed: boolean
  requires?: { sms?: boolean }
  next?: TourId
  hint?: string
  steps: readonly TourStep[]
}

function isTourId(value: string | undefined): value is TourId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TOUR_DEFS, value)
}

function defineTours(): Record<TourId, Tour> {
  const tours = {} as Record<TourId, Tour>
  for (const id of Object.keys(TOUR_DEFS) as TourId[]) {
    // Optional fields are missing on the tours that don't set them, so the union hides them.
    const def = TOUR_DEFS[id]
    const listed = 'listed' in def ? def.listed : undefined
    const requires = 'requires' in def ? def.requires : undefined
    const next = 'next' in def ? def.next : undefined
    const hint = 'hint' in def ? def.hint : undefined
    tours[id] = {
      id,
      title: def.title,
      summary: def.summary,
      section: def.section,
      order: def.order,
      version: def.version,
      listed: listed !== false,
      requires: requires && { sms: requires.sms },
      next: isTourId(next) ? next : undefined,
      hint,
      steps: def.steps,
    }
  }
  return tours
}

/** Id filled in. Callers keep using this instead of the raw defs. */
export const TOURS: Record<TourId, Tour> = defineTours()

export type TourSectionGroup = {
  id: TourSectionId
  title: string
  tours: Tour[]
}

/** Listed tours whose SMS requirement matches, grouped and ordered. */
export function toursBySection(sms: boolean): TourSectionGroup[] {
  const groups: TourSectionGroup[] = []
  for (const section of TOUR_SECTIONS) {
    const tours = (Object.keys(TOURS) as TourId[])
      .map((id) => TOURS[id])
      .filter((tour) => tour.section === section.id && tourShown(tour, sms))
      .sort((a, b) => a.order - b.order)
    if (tours.length > 0) groups.push({ id: section.id, title: section.title, tours })
  }
  return groups
}

/** Whether Customize → Tours should show this tour for the current SMS access. */
export function tourShown(
  tour: { listed: boolean; requires?: { sms?: boolean } },
  sms: boolean,
): boolean {
  if (!tour.listed) return false
  if (tour.requires?.sms === true) return sms
  if (tour.requires?.sms === false) return !sms
  return true
}

/** `new` when never started, `updated` when the stored version is behind. */
export function tourBadge(id: TourId, toursSeen: Record<string, number>): 'new' | 'updated' | null {
  // Any Getting started variant counts: the bank-text ones are never listed.
  const seen = isGettingStarted(id)
    ? (toursSeen[id] ??
      toursSeen['getting-started-sms'] ??
      toursSeen['getting-started-sms-intro'] ??
      toursSeen['getting-started-sms-done'])
    : toursSeen[id]
  if (seen == null) return 'new'
  if (seen < TOURS[id].version) return 'updated'
  return null
}

/** The tour whose first-visit hint belongs on this place, if any. */
export function hintTourFor(placeKey: string): TourId | null {
  for (const id of Object.keys(TOURS) as TourId[]) {
    if (TOURS[id].hint === placeKey) return id
  }
  return null
}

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
    return route.name === 'Activity' ? 'Activity:ActivityHome' : 'Settings:SettingsHome'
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
