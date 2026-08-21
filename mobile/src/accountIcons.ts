import type { ImageSourcePropType } from 'react-native'
import type { AccountIconKey } from './db/types'

/**
 * Bundled PNG marks, keyed like `accounts.icon_key`.
 * Metro needs a static `require` per file.
 */
const SOURCES: Record<AccountIconKey, ImageSourcePropType> = {
  cash: require('../assets/accounts/cash.png'),
  hdfc: require('../assets/accounts/hdfc.png'),
  sbi: require('../assets/accounts/sbi.png'),
  icici: require('../assets/accounts/icici.png'),
  axis: require('../assets/accounts/axis.png'),
  kotak: require('../assets/accounts/kotak.png'),
  yesbank: require('../assets/accounts/yesbank.png'),
  idfc: require('../assets/accounts/idfc.png'),
  indusind: require('../assets/accounts/indusind.png'),
  bob: require('../assets/accounts/bob.png'),
  pnb: require('../assets/accounts/pnb.png'),
  canara: require('../assets/accounts/canara.png'),
  union: require('../assets/accounts/union.png'),
  boi: require('../assets/accounts/boi.png'),
  indianbank: require('../assets/accounts/indianbank.png'),
  federal: require('../assets/accounts/federal.png'),
  hsbc: require('../assets/accounts/hsbc.png'),
  stanchart: require('../assets/accounts/stanchart.png'),
  citi: require('../assets/accounts/citi.png'),
  dbs: require('../assets/accounts/dbs.png'),
  rbl: require('../assets/accounts/rbl.png'),
  amex: require('../assets/accounts/amex.png'),
  onecard: require('../assets/accounts/onecard.png'),
  gpay: require('../assets/accounts/gpay.png'),
  phonepe: require('../assets/accounts/phonepe.png'),
  paytm: require('../assets/accounts/paytm.png'),
  amazonpay: require('../assets/accounts/amazonpay.png'),
  cred: require('../assets/accounts/cred.png'),
  bhim: require('../assets/accounts/bhim.png'),
  mobikwik: require('../assets/accounts/mobikwik.png'),
  whatsapp: require('../assets/accounts/whatsapp.png'),
}

export function accountIconSource(
  iconKey: string | null | undefined,
): ImageSourcePropType | null {
  if (!iconKey) return null
  return iconKey in SOURCES ? SOURCES[iconKey as AccountIconKey] : null
}
