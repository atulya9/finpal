/**
 * Cities treated as “metro” for HRA exemption (50% of salary under Rule 279 of the
 * Income-tax Rules, 2026, which replaced Rule 2A of the 1962 Rules).
 *
 * From tax year 2026–27: original four plus Bengaluru, Hyderabad, Pune, Ahmedabad
 * (Rule 279(1)(c) Table, checked 2026-11-08).
 * All other cities use the non-metro 40% rate.
 */
export const HRA_METRO_CITIES = [
  'Delhi',
  'Mumbai',
  'Kolkata',
  'Chennai',
  'Bengaluru',
  'Hyderabad',
  'Pune',
  'Ahmedabad',
] as const

export type HraMetroCity = (typeof HRA_METRO_CITIES)[number]

/** Short label for selects and UI copy. */
export const HRA_METRO_CITIES_LABEL = HRA_METRO_CITIES.join(', ')

/** Compact label when space is tight (e.g. option text). */
export const HRA_METRO_CITIES_SHORT_LABEL =
  'Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad'
