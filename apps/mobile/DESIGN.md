# Finpal mobile design system

How Finpal's mobile screens are built. It records the style the app already
has, so new screens match it without anyone copying styles by hand.

The website kit (`src/components/ui/` at the repo root) is separate. Never
import it into `apps/mobile/`.

## Layers

| Layer      | Where          | What                                                                                                        |
| ---------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| Tokens     | `src/theme.ts` | Palettes, accents, `space`, `radius`, `font`, `touchMin`, `control`, `opacity`                              |
| Components | `src/ui/`      | `Button`, `BackButton`, `IconButton`, `Chip`, `SegmentedControl`, `DateField`, `ListRow`, `Card`, `Section` |
| Patterns   | this file      | When to use which, and the rules for a screen                                                               |

## Tokens

- **Color**: always `colors.*` from `useTheme()` / `useThemedStyles()`. Never a
  hex value in a screen, because palettes and accents swap at runtime.
  - `primary` / `onPrimary`: the main action and selected state.
  - `danger` / `onDanger`: actions that destroy data.
  - `debit*` / `credit*`: money out / money in. Never use them for anything else.
  - `surface` (cards, footers, sheets) sits on `background`. Use `surfaceMuted` for wells.
  - `text` / `textMuted`. `border` for hairlines and outlines.
- **Spacing**: `space.xxs 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 24`. Page gutter is `space.lg`.
- **Radius**: `radius.xs 4` · `radius.md` for chips and inputs, `radius.lg` for buttons and cards,
  `radius.xl` for modal cards, `radius.pill` for segmented tracks.
- **Type**: `font.hero 40` (hero totals) · `display 28` (big amounts) · `title 22` (screen heading, 700) ·
  `label 18` (emphasised row titles and amounts) · `body 16` · `small 13` · `caption 12`.
- **Touch**: buttons, row actions and icon buttons are at least `touchMin` (44pt).
  Chips (`control.chip`, 40) and the back link (`control.back`, 36) draw shorter;
  `hitSlop` brings their touch target to 44. A compact `Button` (`size="sm"`) does the same.
- **Control heights**: `control.button 48` · `control.chip 40` · `control.chipSm 36` · `control.back 36`.
- **Feedback**: pressed controls use `opacity.pressed` (0.88), disabled ones
  `opacity.disabled` (0.45).
- **Readable width**: `contentMaxWidth` (640). `SceneFrame` wraps each stack
  screen and the Add tab, not the navigator, so a native stack stays full width
  for the edge swipe. `ContentColumn` centers other full-screen pages. Both keep
  content off side cutouts. Phones are narrower, so portrait layout does not change.

## Components

### `Button`

Full-width action, usually in the screen footer.

```tsx
<Button label="Save" onPress={save} />
<Button label="New budget" icon="add" iconSize={22} onPress={create} />
<Button variant="danger" icon="trash-outline" label="Delete selected"
  disabled={selectedCount === 0} onPress={confirmDeleteSelected} />
```

- `primary`: a screen's one main action.
- `secondary`: outlined, sits beside a filled button (Merge next to Delete).
- `danger`: deletes. Always confirm with an `Alert` before you destroy data.
- `text`: no fill, no border. The label is `colors.primary` at weight 600.
- `size="md"` (default): full width, height `control.button`, horizontal padding `space.lg`.
- `size="sm"`: compact inline action. Visual height `control.chip`, `font.small`
  label, horizontal padding `space.md`, hugs its label (`alignSelf: 'flex-start'`,
  unless `style` overrides). `hitSlop` keeps the 44pt target.
- `numberOfLines` caps the label so a long name truncates (`Merge into …`).
- Two side by side: wrap them in a row with `gap: space.sm` and give each
  `style={{ flex: 1 }}`.

```tsx
<Button variant="text" size="sm" label="Confirm" onPress={confirm} />
```

### `BackButton`

The "‹ Customize" link above a pushed screen's title. Its label names the
screen it returns to, and the accessibility label is derived from it.

```tsx
<BackButton label="Customize" onPress={onBack} />
```

### `IconButton`

A bare icon with a 44pt hit area, for row actions and header overflow menus.
`accessibilityLabel` is required.

```tsx
<IconButton
  icon="trash-outline"
  tone="danger"
  accessibilityLabel={`Delete ${item.name}`}
  onPress={() => confirmDelete(item)}
/>
```

### `Chip`

A selectable option in a wrapping cloud (`flexDirection: 'row', flexWrap: 'wrap', gap: space.sm`).

```tsx
<Chip label={opt.label} selected={on} onPress={() => applyPreset(opt.value)} />
<Chip label={item.name} selected={on} multiple onPress={() => toggle(item.id)} />
```

- Single choice (a type, a preset): screen readers hear a button with `selected`.
- `multiple`: screen readers hear a checkbox with `checked`.
- Omit `selected` for an action chip ("···", "+ Add", a caption that opens a sheet).
  Screen readers hear a button and no `accessibilityState`.
- An "All …" chip that clears a multi-select is single-choice.
- Pass `leading` for an icon or emoji before the label. An empty `label` with a
  `leading` icon renders the icon only, with no stray gap.

- `size="sm"` draws at `control.chipSm` for the dense Add and Edit forms. `hitSlop` keeps 44.
- On Add and Edit, Category, Labels and Accounts go through `QuickChipCloud`
  (`src/components/TxnChips.tsx`): the first five in saved order, any selected one
  further down in front, then "···" for the full sheet. `AccountChip` and
  `CategoryChip` there draw an account (with its icon) or a category (with its emoji).

### `SegmentedControl`

A few mutually exclusive options in one pill.

```tsx
<SegmentedControl
  options={[
    { value: 'spend', label: 'Expense', tint: colors.debit },
    { value: 'income', label: 'Income', tint: colors.credit },
  ]}
  value={purpose}
  onChange={setPurpose}
/>
```

- Track: `radius.pill`, `surfaceMuted`, padding `space.xxs` / `space.xs`.
- Equal-width segments, min height `control.chip`. The selected segment is
  `surface` with a `text` label at 600; the rest are `textMuted`.
- `tint` colours the selected label (Expense / Income use debit / credit).
- `size="sm"` uses `control.chipSm` segments (Add and Edit).

### `DateField`

A compact date-and-time field that opens the picker. It is an input, so it keeps the
neutral field look (`border`, `surface`, `text` at `font.body` 500).

```tsx
<DateField value={formatWhen(when.toISOString())} onPress={openDateTime} />
```

- Each segment is a button that reports `selected`.

### `ListRow`

A settings-style row.

```tsx
<ListRow title="Categories" subtitle="Income and expense" onPress={openCategories} />
<ListRow title="Version" value="1.4" trailing={null} />
```

- `minHeight` is `touchMin + space.md`. Padding is `space.lg` horizontal and
  `space.md` vertical.
- Title is `font.body` 600 `text`. Subtitle is `font.small` `textMuted`.
  `value` sits on the right in `textMuted`.
- `onPress` shows a chevron. Pass `trailing={null}` to hide it, or a node to
  replace it. `leading` is an icon before the title.
- `divider` draws a hairline `border` along the bottom.
- Pressed opacity is `opacity.pressed`.

### `Card` and `Section`

```tsx
<Section title="Data">
  <Card padded={false}>
    <ListRow title="Backup" onPress={openBackup} divider />
  </Card>
</Section>
```

- `Card`: `surface`, `radius.lg`, overflow hidden. Padding is `space.lg` unless
  `padded={false}` (rows pad themselves).
- `Section`: an optional title (`font.small`, 600, `textMuted`, `space.sm` below,
  `space.xs` of horizontal margin) above its children.

## Screen patterns

- **Pushed screen header**: `BackButton`, then the title (`font.title`, 700, `text`),
  then an optional subheading (`font.small`, `textMuted`). Gutter `space.lg`.
- **Footer**: `surface` background, hairline `border` on top, padding
  `space.lg` / `space.md`, holding one `Button` or a row of two.
- **Selection mode** (lists): the footer swaps from "New …" to "Delete
  selected" (`danger`, disabled at zero). The list itself stays put.
- **Sheet or modal**: use `BottomSheet` for pickers and action lists. Use
  `FadeScaleModal` with a `surface` card (`radius.xl`) for short forms and
  merges. Use a pushed screen for anything with more than one field to scroll.
- **Destructive actions**: `danger` color plus a confirming `Alert`. Trash
  permanently deletes, so the copy says so.
- **Money**: integer paise in, `format.ts` helpers out. Debit and credit
  colors only for amounts.

## Rules for new code

1. Use `src/ui/` when a component fits. If one almost fits, extend it (a
   variant or prop) rather than restyling it locally.
2. No hard-coded colors. Avoid raw numbers for `fontSize`, `borderRadius` and
   spacing when a token exists.
3. When you touch a screen, move its local copy of a shared control onto
   `src/ui/`. The result should look the same.
4. Date fields are inputs, not buttons — they keep the neutral field style
   (`colors.border`, `colors.text`, `font.body`). Do not use `Button` for a date.

## Known drift (not yet migrated)

`src/ui/designTokens.test.ts` fails on a hex color, a raw `fontSize` or a raw
`borderRadius` in `screens/`. A line that must stay raw says why with
`// design-exempt: <reason>`.

These stay local on purpose, until a shared component grows the prop they need:

| Where                                    | What                                               | Missing in `src/ui/`                                              |
| ---------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- |
| Entry                                    | Add button                                         | `Button` can't paint a kind-coloured fill with a background label |
| Entry, TransactionEditor                 | "(new)" category chip                              | Dashed border                                                     |
| BudgetEditor                             | Date fields                                        | `DateField` has no range or empty state                           |
| TransactionEditor                        | Sheet action rows, SMS expander                    | `ListRow` would change their layout                               |
| Activity                                 | Filter Reset / Done, row label pills, `MonthPager` | No matching variant                                               |
| Notifications                            | Location / frequency control                       | `SegmentedControl` has no disabled state or hugging segments      |
| Budgets, Categories, Labels              | Drag lists, weekday chips, day grid                | Long-press, flex and inverted-fill props                          |
| Backup                                   | Passphrase / Restore rows, preview counts          | Compact two-column metrics                                        |
| CategoryEditor                           | Emoji tiles                                        | A 20pt glyph in a 44pt tile                                       |
| Charts (`components/*Chart.tsx`, donuts) | Axis and legend type at 10–11pt, 2–3pt radii       | Chart-scale tokens; not covered by the test                       |
| Everywhere                               | `lineHeight` literals                              | No line-height tokens yet                                         |
| `SegmentedControl`                       | No group `accessibilityLabel`                      | A label prop                                                      |
