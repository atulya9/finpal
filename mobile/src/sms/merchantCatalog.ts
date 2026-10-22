import type { TxPurpose } from '../types'

/** Public merchant facts only. Personal payees and learned aliases stay in SQLite. */
export const MERCHANT_CATALOG_VERSION = 8
export const MERCHANT_CATALOG_REVIEWED_AT = '2026-10-22'

export const ENRICHMENT_CATEGORIES = {
  food: { name: 'food', emoji: '🍽️' },
  groceries: { name: 'groceries', emoji: '🛒' },
  travel: { name: 'travel', emoji: '🚕' },
  shopping: { name: 'shopping', emoji: '🛍️' },
  bills: { name: 'bills', emoji: '📄' },
  health: { name: 'health', emoji: '🏥' },
  fuel: { name: 'fuel', emoji: '⛽' },
  entertainment: { name: 'entertainment', emoji: '🎟️' },
  education: { name: 'education', emoji: '📚' },
  investments: { name: 'investments', emoji: '📈', kind: 'either' },
} as const
export type MerchantCategoryKey = keyof typeof ENRICHMENT_CATEGORIES

/**
 * Default: whole words in the payee, or a card descriptor cut off inside the alias.
 * `words`: whole words only, never a cut-off reading. `exact`: the whole payee.
 */
export type MerchantAlias = { value: string; mode?: 'words' | 'exact' | 'prefix' }
export type MerchantRecord = {
  id: string
  name: string
  aliases: readonly MerchantAlias[]
  category: MerchantCategoryKey | null
  role: 'merchant' | 'group' | 'intermediary'
  sources: readonly string[]
  /** Why recognising the entity alone cannot safely determine a category. */
  caution?: string
  /** Suggested transaction type, e.g. investing moves your own money rather than spending it. */
  kind?: TxPurpose
}

function merchant(
  id: string, name: string, category: MerchantCategoryKey | null,
  aliases: readonly (string | MerchantAlias)[], sources: readonly string[],
  extra: Partial<Pick<MerchantRecord, 'role' | 'caution' | 'kind'>> = {},
): MerchantRecord {
  return { id: `merchant:${id}`, name, category, aliases: aliases.map(alias => typeof alias === 'string' ? { value: alias } : alias), sources, role: 'merchant', ...extra }
}

/** Brokers, fund platforms and clearing houses move money into the user's own holdings. */
function investing(id: string, name: string, aliases: readonly (string | MerchantAlias)[], sources: readonly string[]): MerchantRecord {
  return merchant(id, name, 'investments', aliases, sources, {
    kind: 'transfer',
    caution: 'Investing moves your own money; change the type if this was a fee or a purchase.',
  })
}

/** A power distributor: bills only, matched by legal name or its whole-payee acronym. */
function discom(id: string, name: string, legal: readonly string[], source: string, acronyms: readonly string[] = [id]): MerchantRecord {
  // Banks often print `CO` for `COMPANY`, and matching drops `CO` as a legal word.
  const abbreviated = legal.filter(value => /\bcompany\b/.test(value)).map(value => value.replace(/\s*\bcompany\b/, ''))
    .filter(value => !acronyms.includes(value))
  // Board names open with a state or city (`MAHARASHTRA STA…`), so a cut-off reading is never safe.
  const names = [...legal, ...abbreviated].map(value => ({ value, mode: 'words' as const }))
  return merchant(id, name, 'bills', [...names, ...acronyms.map(value => ({ value, mode: 'exact' as const }))], [source])
}

const swiggy = ['https://www.swiggy.com/instamart/privacy-policy', 'https://www.swiggy.com/corporate/wp-content/uploads/2025/12/Swiggy-Condensed-Interim-Consolidated-Sep25-Signed.pdf']
const eternal = ['https://www.eternal.com/']
const rebel = ['https://www.rebelfoods.com/franchise']
const jubilant = ['https://www.jubilantfoodworks.com/Uploads/Files/736jf-PressRelease.pdf']
const devyani = ['https://dil-rjcorp.com/happenings/devyani-intl-and-pvr-inox-forms-jv-to-operate-food-courts-in-shopping-malls/']
const reliance = ['https://www.relianceretail.com/']
const tata = ['https://www.tataneu.com/']

/** Category choices are conservative product defaults, not purchase-level MCC claims. */
export const MERCHANT_CATALOG: readonly MerchantRecord[] = [
  merchant('swiggy-instamart', 'Swiggy Instamart', 'groceries', ['swiggy instamart', 'instamart'], swiggy),
  merchant('swiggy-food', 'Swiggy Food', 'food', ['swiggy food', 'swiggy food delivery'], swiggy),
  merchant('swiggy', 'Swiggy', null, ['swiggy', 'bundl technologies'], swiggy, { role: 'group', caution: 'Food delivery, groceries, and other services share this company.' }),
  merchant('zomato', 'Zomato', 'food', ['zomato'], eternal),
  merchant('blinkit', 'Blinkit', 'groceries', ['blinkit', 'blink commerce', 'grofers'], [...eternal, 'https://blinkit.com/blog/grofers-blinkit/', 'https://blinkit.com/terms']),
  merchant('district', 'District', null, [{ value: 'district', mode: 'exact' }, 'district by zomato'], eternal, { caution: 'Dining, movies, and events have different spending purposes.' }),
  merchant('eternal', 'Eternal', null, [{ value: 'eternal', mode: 'exact' }], eternal, { role: 'group', caution: 'The parent operates Zomato, Blinkit, District, and Hyperpure.' }),
  merchant('dominos', "Domino’s", 'food', ['dominos', 'domino s pizza'], jubilant),
  merchant('popeyes', 'Popeyes', 'food', ['popeyes'], jubilant),
  merchant('dunkin', 'Dunkin’', 'food', ['dunkin'], jubilant),
  merchant('hongs-kitchen', "Hong’s Kitchen", 'food', ['hong s kitchen', 'hongs kitchen'], jubilant),
  merchant('jubilant', 'Jubilant FoodWorks', null, ['jubilant foodworks', 'jubilant food works'], jubilant, { role: 'group', caution: 'Several restaurants and packaged-food brands share this parent.' }),
  merchant('kfc', 'KFC', 'food', [{ value: 'kfc', mode: 'exact' }, 'kentucky fried chicken'], devyani),
  merchant('pizza-hut', 'Pizza Hut', 'food', ['pizza hut', 'pizzahut'], devyani),
  merchant('costa', 'Costa Coffee', 'food', ['costa coffee'], devyani),
  merchant('devyani', 'Devyani International', 'food', ['devyani international'], devyani, { role: 'group' }),
  merchant('taco-bell', 'Taco Bell', 'food', ['taco bell', 'tacobell', 'burman hospitality'], ['https://www.tacobell.co.in/privacy-policy']),
  merchant('mcdonalds', 'McDonald’s', 'food', ['mcdonalds', 'mcdonald s'], ['https://www.mcdonaldsindia.com/']),
  merchant('burger-king', 'Burger King', 'food', ['burger king', 'burgerking'], ['https://stores.burgerking.in/']),
  merchant('restaurant-brands-asia', 'Restaurant Brands Asia', 'food', ['restaurant brands asia'], ['https://stores.burgerking.in/burger-king-fast-food-restaurant-new-palasia-indore-285123/Offers'], { role: 'group' }),
  merchant('starbucks', 'Starbucks', 'food', ['starbucks', 'tata starbucks'], ['https://stores.starbucks.in/store-pages/starbucks-new-delhi-33/']),
  merchant('faasos', 'Faasos', 'food', ['faasos'], rebel),
  merchant('behrouz', 'Behrouz Biryani', 'food', ['behrouz'], rebel),
  merchant('oven-story', 'Oven Story', 'food', ['oven story', 'ovenstory'], rebel),
  merchant('eatsure', 'EatSure', 'food', ['eatsure', 'eat sure'], ['https://www.rebelfoods.com/']),
  merchant('rebel-foods', 'Rebel Foods', 'food', ['rebel foods'], rebel, { role: 'group' }),
  merchant('bigbasket', 'BigBasket', 'groceries', ['bigbasket', 'big basket', 'innovative retail concepts', { value: 'innovative retail', mode: 'exact' }, { value: 'innovative', mode: 'exact' }, { value: 'innovative com', mode: 'exact' }, 'bigbasket com', 'supermarket grocery supplies'], ['https://www.bigbasket.com/fp/web/b2b-about-us/', 'https://www.bigbasket.com/fp/web/b2b-privacy-policy/']),
  // Zepto Marketplace is the grocery app's seller; the cafe keeps its own aliases.
  merchant('zepto', 'Zepto', 'groceries', ['zepto', 'zepto marketplace', 'zepto groceries', 'zepto grocery'], ['https://www.zepto.com/s/terms-of-service']),
  merchant('zepto-cafe', 'Zepto Cafe', 'food', ['zepto cafe'], ['https://www.zepto.com/s/terms-of-service']),
  merchant('dmart', 'DMart', 'groceries', ['dmart', 'd mart', 'avenue supermarts'], ['https://www.dmartindia.com/']),
  merchant('reliance-smart', 'Reliance SMART', 'groceries', ['reliance smart', 'reliance fresh'], ['https://relianceretail.com/reliance-smart.html']),
  merchant('jiomart', 'JioMart', null, ['jiomart', 'jio mart'], ['https://www.relianceretail.com/reliance-jiomart.html'], { caution: 'The marketplace includes groceries, electronics, fashion, and other goods.' }),
  merchant('nykaa', 'Nykaa', 'shopping', ['nykaa', 'fsn e commerce', 'fsn ecommerce', 'fsn brands'], ['https://www.nykaa.com/terms-conditions']),
  merchant('flipkart', 'Flipkart', 'shopping', ['flipkart'], ['https://www.flipkart.com/pages/terms']),
  merchant('myntra', 'Myntra', 'shopping', ['myntra'], ['https://www.myntra.com/termsofuse']),
  merchant('ajio', 'AJIO', 'shopping', ['ajio'], reliance),
  merchant('reliance-digital', 'Reliance Digital', 'shopping', ['reliance digital'], reliance),
  merchant('reliance-trends', 'Reliance Trends', 'shopping', ['reliance trends'], reliance),
  merchant('reliance-retail', 'Reliance Retail', null, ['reliance retail'], reliance, { role: 'group', caution: 'The parent operates several kinds of retail businesses.' }),
  merchant('croma', 'Croma', 'shopping', ['croma', 'infiniti retail'], ['https://www.croma.com/terms-of-use']),
  merchant('tata-cliq', 'Tata CLiQ', 'shopping', ['tata cliq', 'tatacliq'], tata),
  merchant('decathlon', 'Decathlon', 'shopping', ['decathlon', 'decathlon sports india'], ['https://www.decathlon.in/page/decathlon-terms-and-condition']),
  merchant('lenskart', 'Lenskart', 'shopping', ['lenskart', 'lenskart solutions'], ['https://www.lenskart.com/terms-conditions']),
  merchant('ikea', 'IKEA', null, ['ikea', 'ikea india'], ['https://www.ikea.com/in/en/customer-service/terms-conditions/'], { caution: 'Furniture, restaurant and other services share the IKEA name.' }),
  merchant('ikea-restaurant', 'IKEA Restaurant', 'food', ['ikea restaurant', 'ikea food'], ['https://www.ikea.com/in/en/customer-service/terms-conditions/']),
  merchant('urban-company', 'Urban Company', null, ['urban company', 'urbanclap', 'urbanclap technologies'], ['https://investorrelations.urbancompany.com/ipo-disclosures/material-contracts'], { caution: 'Home maintenance and personal care services have different spending purposes.' }),
  merchant('amazon-pay', 'Amazon Pay', null, ['amazon pay', 'amazonpay'], ['https://www.amazon.in/amazonpay/'], { role: 'intermediary', caution: 'The payment service does not identify the underlying purchase.' }),
  merchant('amazon-shopping', 'Amazon Shopping', 'shopping', ['amazon marketplace', 'amazon shopping', 'amazon seller services'], ['https://www.amazon.in/gp/help/customer/display.html?nodeId=GLSBYFE9MGKKQXXM']),
  merchant('amazon', 'Amazon', null, [{ value: 'amazon', mode: 'words' }, { value: 'amzn', mode: 'exact' }], ['https://www.amazon.in/'], { role: 'group', caution: 'Retail, payments, and digital services share this brand.' }),
  merchant('uber', 'Uber', 'travel', ['uber india', 'uber india systems', 'uber'], ['https://www.uber.com/in/en/legal/general-terms-of-use/']),
  merchant('ola', 'Ola Cabs', 'travel', ['olacabs', 'ola cabs', 'ani technologies', { value: 'ola', mode: 'exact' }], ['https://www.olacabs.com/info/faqs#termsAndConditions']),
  merchant('rapido', 'Rapido', 'travel', ['rapido', 'roppen transportation'], ['https://www.rapido.bike/CustomerTerms']),
  merchant('irctc', 'IRCTC', 'travel', ['irctc', 'indian railway catering'], ['https://www.irctc.co.in/']),
  merchant('makemytrip', 'MakeMyTrip', 'travel', ['makemytrip', 'make my trip'], ['https://www.makemytrip.com/legal/user_agreement.html']),
  merchant('goibibo', 'Goibibo', 'travel', ['goibibo', 'go ibibo'], ['https://www.goibibo.com/info/user-agreement/']),
  merchant('redbus', 'redBus', 'travel', ['redbus', 'red bus'], ['https://www.redbus.in/info/termscondition']),
  merchant('ibibo', 'Ibibo Group', 'travel', ['ibibo group', { value: 'IBIBOGROUP', mode: 'prefix' }], ['https://www.goibibo.com/info/user-agreement/'], { role: 'group' }),
  merchant('ixigo', 'ixigo', 'travel', ['ixigo', 'le travenues'], ['https://rocket.ixigo.com/legal/Prospectus.pdf']),
  merchant('abhibus', 'AbhiBus', 'travel', ['abhibus', 'abhi bus'], ['https://www.abhibus.com/uber/terms']),
  merchant('confirmtkt', 'ConfirmTkt', 'travel', ['confirmtkt'], ['https://www.ixigo.com/']),
  merchant('easemytrip', 'EaseMyTrip', 'travel', ['easemytrip', 'easy trip planners'], ['https://www.easemytrip.com/terms.html']),
  merchant('cleartrip', 'Cleartrip', 'travel', ['cleartrip'], ['https://www.cleartrip.com/terms/']),
  merchant('indigo', 'IndiGo', 'travel', ['interglobe aviation', 'indigo airlines', { value: 'indigo', mode: 'exact' }], ['https://www.goindigo.in/information/conditions-of-carriage.html']),
  merchant('air-india-express', 'Air India Express', 'travel', ['air india express'], ['https://www.airindiaexpress.com/']),
  merchant('air-india', 'Air India', 'travel', ['air india'], ['https://www.airindia.com/']),
  merchant('spicejet', 'SpiceJet', 'travel', ['spicejet', 'spice jet'], ['https://www.spicejet.com/']),
  merchant('akasa', 'Akasa Air', 'travel', ['akasa air', 'snv aviation'], ['https://www.akasaair.com/']),
  merchant('apollo-pharmacy', 'Apollo Pharmacy', 'health', ['apollo pharmacy', 'apollo pharmacies'], ['https://www.apollopharmacy.in/corporate/CSR_Policy.pdf']),
  merchant('tata-1mg', 'Tata 1mg', 'health', ['tata 1mg', '1mg healthcare', { value: '1mg', mode: 'exact' }], ['https://www.1mg.com/information/healthpartner-agreement']),
  merchant('pharmeasy', 'PharmEasy', 'health', ['pharmeasy', 'axelia solutions'], ['https://pharmeasy.in/legal/terms-and-conditions-swasth']),
  merchant('netmeds', 'Netmeds', 'health', ['netmeds'], ['https://www.relianceretail.com/netmeds.html']),
  merchant('airtel', 'Airtel', 'bills', ['bharti airtel', 'airtel'], ['https://www.airtel.in/']),
  merchant('jio', 'Jio', 'bills', ['reliance jio infocomm', 'jio recharge', 'jio fiber', 'jiofiber'], ['https://www.jio.com/jcms/en-in/regulatory/']),
  merchant('vi', 'Vi', 'bills', ['vodafone idea', 'vodafone', { value: 'vi', mode: 'exact' }], ['https://www.myvi.in/vodafone-idea/terms-and-conditions']),
  merchant('netflix', 'Netflix', 'entertainment', ['netflix'], ['https://www.netflix.com/in/']),
  merchant('spotify', 'Spotify', 'entertainment', ['spotify'], ['https://www.spotify.com/in-en/legal/end-user-agreement/']),
  merchant('jiostar', 'JioHotstar', 'entertainment', ['jiohotstar', 'jio hotstar', 'hotstar'], ['https://www.jiostar.com/']),
  merchant('sonyliv', 'SonyLIV', 'entertainment', ['sonyliv', 'sony liv'], ['https://www.sonyliv.com/terms-of-use']),
  merchant('bookmyshow', 'BookMyShow', 'entertainment', ['bookmyshow', 'book my show', 'bigtree entertainment'], ['https://in.bookmyshow.com/static/terms-and-conditions/']),
  merchant('pvr-inox', 'PVR INOX', 'entertainment', ['pvr inox', 'pvr cinemas', 'inox leisure', { value: 'pvr', mode: 'exact' }], ['https://pvrorigin-www.pvrcinemas.com/terms-conditions/']),
  merchant('udemy', 'Udemy', 'education', ['udemy'], ['https://www.udemy.com/en/terms/']),
  merchant('coursera', 'Coursera', 'education', ['coursera'], ['https://www.coursera.org/about/terms']),
  merchant('iocl', 'IndianOil', 'fuel', ['indian oil', 'indianoil', { value: 'iocl', mode: 'exact' }], ['https://www.iocl.com/pages/BusinessEnquiry']),
  merchant('bpcl', 'Bharat Petroleum', 'fuel', ['bharat petroleum', { value: 'bpcl', mode: 'exact' }], ['https://www.bharatpetroleum.in/bharat-petroleum/pdf/RETAIL.pdf']),
  merchant('hpcl', 'Hindustan Petroleum', 'fuel', ['hindustan petroleum', 'hp petrol pump', { value: 'hpcl', mode: 'exact' }], ['https://www.hindustanpetroleum.com/hp-retail/', 'https://www.hindustanpetroleum.com/pages/CNG-Selling-Outlets']),
  merchant('jio-bp', 'Jio-bp', 'fuel', ['jio bp', 'reliance bp mobility'], ['https://www.jiobp.com/who-we-are/at-a-glance']),
  merchant('razorpay', 'Razorpay', null, ['razorpay'], ['https://razorpay.com/terms/'], { role: 'intermediary' }),
  merchant('payu', 'PayU', null, ['payu', 'payu payments', 'payumoney'], ['https://payu.in/tnc-new/', 'https://payu.in/payu-payments-privacy-statement/'], { role: 'intermediary' }),
  merchant('billdesk', 'BillDesk', null, ['billdesk', 'indiaideas', 'indiaideas com'], ['https://online.billdesk.com/terms.htm'], { role: 'intermediary' }),
  merchant('cred', 'CRED', null, ['dreamplug technologies', { value: 'cred', mode: 'exact' }], ['https://cred.club/legal/privacy'], { role: 'intermediary' }),
  // ICCL clears BSE StAR MF orders, so mandates to it are mutual fund purchases.
  investing('iccl', 'Indian Clearing Corporation', ['indian clearing corporation', { value: 'indian clearing corp', mode: 'prefix' }, { value: 'iccl', mode: 'exact' }],
    ['https://www.bseindia.com/markets/MarketInfo/DownloadAttach.aspx?attachedId=5ce7c620-5aa6-4ccc-9edc-97daae6552d3&id=20250429-49']),
  // Payment services and wallets name the rail, not the purchase.
  merchant('paytm', 'Paytm', null, ['paytm', 'one97 communications'], ['https://paytm.com/'], { role: 'intermediary' }),
  merchant('phonepe', 'PhonePe', null, ['phonepe'], ['https://www.phonepe.com/'], { role: 'intermediary' }),
  merchant('cashfree', 'Cashfree', null, ['cashfree', 'cashfree payments'], ['https://www.cashfree.com/'], { role: 'intermediary' }),
  merchant('bharatpe', 'BharatPe', null, ['bharatpe', 'resilient innovations'], ['https://bharatpe.com/'], { role: 'intermediary' }),
  merchant('pine-labs', 'Pine Labs', null, ['pine labs'], ['https://www.pinelabs.com/'], { role: 'intermediary' }),
  merchant('ccavenue', 'CCAvenue', null, ['ccavenue', 'infibeam avenues'], ['https://www.ccavenue.com/'], { role: 'intermediary' }),
  merchant('easebuzz', 'Easebuzz', null, ['easebuzz'], ['https://easebuzz.in/'], { role: 'intermediary' }),
  merchant('mobikwik', 'MobiKwik', null, ['mobikwik', 'one mobikwik systems'], ['https://www.mobikwik.com/'], { role: 'intermediary' }),
  merchant('google-pay', 'Google', null, ['google india digital', 'google india digital services', 'google pay'], ['https://pay.google.com/'],
    { role: 'intermediary', caution: 'App store, subscription and payment purchases share this name.' }),
  merchant('reward360', 'Reward360', null, ['reward360', 'reward 360', 'reward360 global services'], ['https://www.reward360.com/'],
    { role: 'intermediary', caution: 'Rewards and voucher purchases do not identify what was bought.' }),
  // Investing moves money into the user's own holdings.
  investing('zerodha', 'Zerodha', ['zerodha', 'zerodha broking', 'iccl zerodha', 'icclzerodha'], ['https://zerodha.com/']),
  investing('groww', 'Groww', ['groww', 'nextbillion technology'], ['https://groww.in/']),
  investing('upstox', 'Upstox', ['upstox', 'rksv securities'], ['https://upstox.com/']),
  investing('angel-one', 'Angel One', [{ value: 'angel one', mode: 'exact' }, 'angel broking'], ['https://www.angelone.in/']),
  investing('kuvera', 'Kuvera', ['kuvera'], ['https://kuvera.in/']),
  investing('paytm-money', 'Paytm Money', ['paytm money'], ['https://www.paytmmoney.com/']),
  investing('indmoney', 'INDmoney', ['indmoney', 'finwizard technology'], ['https://www.indmoney.com/']),
  investing('dhan', 'Dhan', [{ value: 'dhan', mode: 'exact' }, 'moneylicious securities'], ['https://dhan.co/']),
  investing('nse-clearing', 'NSE Clearing', ['nse clearing', { value: 'nsccl', mode: 'exact' }], ['https://www.nseindia.com/']),
  investing('cams', 'CAMS', ['computer age management services', { value: 'cams', mode: 'exact' }], ['https://www.camsonline.com/']),
  investing('kfintech', 'KFintech', ['kfin technologies', 'kfintech'], ['https://www.kfintech.com/']),
  merchant('meesho', 'Meesho', 'shopping', ['meesho', 'fashnear technologies'], ['https://www.meesho.com/']),
  merchant('lifestyle', 'Lifestyle', 'shopping', ['lifestyle international', 'lifestyle stores'], ['https://www.lifestylestores.com/']),
  merchant('westside', 'Westside', 'shopping', [{ value: 'westside', mode: 'exact' }, 'westside unit of trent'], ['https://www.westside.com/']),
  merchant('zudio', 'Zudio', 'shopping', ['zudio'], ['https://www.trentlimited.com/']),
  merchant('trent', 'Trent', 'shopping', [{ value: 'trent', mode: 'exact' }], ['https://www.trentlimited.com/'], { role: 'group' }),
  merchant('shoppers-stop', 'Shoppers Stop', 'shopping', ['shoppers stop'], ['https://www.shoppersstop.com/']),
  merchant('pantaloons', 'Pantaloons', 'shopping', ['pantaloons'], ['https://www.pantaloons.com/']),
  merchant('max-fashion', 'Max Fashion', 'shopping', ['max fashion'], ['https://www.maxfashion.in/']),
  merchant('hm', 'H&M', 'shopping', ['h and m hennes', 'hennes and mauritz'], ['https://www2.hm.com/en_in/']),
  merchant('uniqlo', 'Uniqlo', 'shopping', ['uniqlo'], ['https://www.uniqlo.com/in/']),
  merchant('bata', 'Bata', 'shopping', ['bata india', 'bata store'], ['https://www.bata.com/in/']),
  merchant('titan', 'Titan', 'shopping', ['titan company'], ['https://www.titancompany.in/']),
  merchant('tanishq', 'Tanishq', 'shopping', [{ value: 'tanishq', mode: 'exact' }, 'tanishq jewellery'], ['https://www.tanishq.co.in/']),
  merchant('caratlane', 'CaratLane', 'shopping', ['caratlane', 'carat lane'], ['https://www.caratlane.com/']),
  merchant('kalyan-jewellers', 'Kalyan Jewellers', 'shopping', ['kalyan jewellers'], ['https://www.kalyanjewellers.net/']),
  merchant('firstcry', 'FirstCry', 'shopping', ['firstcry', 'first cry', 'brainbees solutions'], ['https://www.firstcry.com/']),
  merchant('pepperfry', 'Pepperfry', 'shopping', ['pepperfry'], ['https://www.pepperfry.com/']),
  merchant('miniso', 'Miniso', 'shopping', ['miniso'], ['https://www.miniso.com/']),
  merchant('lavie', 'Lavie', 'shopping', [{ value: 'lavie', mode: 'exact' }, 'lavie world', 'bagzone lifestyles'], ['https://www.lavieworld.com/']),
  merchant('oneplus', 'OnePlus', 'shopping', ['oneplus', 'one plus'], ['https://www.oneplus.in/']),
  merchant('ratnadeep', 'Ratnadeep', 'groceries', [{ value: 'ratnadeep', mode: 'exact' }, 'ratnadeep retail', 'ratnadeep super market', 'ratnadeep supermarket'], ['https://www.ratnadeep.com/']),
  merchant('vijetha', 'Vijetha Supermarkets', 'groceries', ['vijetha super', 'vijetha supermarkets'], ['https://vijetha.in/']),
  merchant('more', 'More', 'groceries', ['more retail', 'more supermarket'], ['https://www.moreretail.in/']),
  merchant('spencers', 'Spencer’s', 'groceries', ['spencers retail', 'spencer s retail'], ['https://www.spencers.in/']),
  merchant('licious', 'Licious', 'groceries', ['licious', 'delightful gourmet'], ['https://www.licious.in/']),
  merchant('country-delight', 'Country Delight', 'groceries', ['country delight'], ['https://www.countrydelight.in/']),
  merchant('karachi-bakery', 'Karachi Bakery', 'food', ['karachi bakery'], ['https://www.karachibakery.com/']),
  merchant('haldirams', 'Haldiram’s', 'food', ['haldiram', 'haldirams'], ['https://www.haldirams.com/']),
  merchant('bikanervala', 'Bikanervala', 'food', ['bikanervala', 'bikanervala foods'], ['https://www.bikanervala.com/']),
  merchant('chaayos', 'Chaayos', 'food', ['chaayos', 'chhayos', 'sunshine teahouse'], ['https://chaayos.com/']),
  merchant('theobroma', 'Theobroma', 'food', ['theobroma', 'theobroma foods'], ['https://theobroma.in/']),
  merchant('california-burrito', 'California Burrito', 'food', ['california burrito'], ['https://www.californiaburrito.in/']),
  merchant('third-wave', 'Third Wave Coffee', 'food', ['third wave coffee'], ['https://www.thirdwavecoffee.in/']),
  merchant('barbeque-nation', 'Barbeque Nation', 'food', ['barbeque nation'], ['https://www.barbequenation.com/']),
  merchant('wow-momo', 'Wow! Momo', 'food', ['wow momo'], ['https://wowmomo.com/']),
  merchant('baskin-robbins', 'Baskin Robbins', 'food', ['baskin robbins'], ['https://baskinrobbinsindia.com/']),
  merchant('indian-railways', 'Indian Railways', 'travel', ['indian railways'], ['https://indianrailways.gov.in/']),
  merchant('namma-yatri', 'Namma Yatri', 'travel', ['namma yatri', 'nammayatri'], ['https://nammayatri.in/']),
  merchant('vijaya-diagnostic', 'Vijaya Diagnostic', 'health', ['vijaya diagnostic', 'vijaya diagnostic centre'], ['https://www.vijayadiagnostic.com/']),
  merchant('lal-pathlabs', 'Dr Lal PathLabs', 'health', ['lal pathlabs', 'dr lal path labs', 'lal path labs'], ['https://www.lalpathlabs.com/']),
  merchant('thyrocare', 'Thyrocare', 'health', ['thyrocare', 'thyrocare technologies'], ['https://www.thyrocare.com/']),
  merchant('metropolis', 'Metropolis Healthcare', 'health', ['metropolis healthcare'], ['https://www.metropolisindia.com/']),
  merchant('medplus', 'MedPlus', 'health', ['medplus', 'medplus health services'], ['https://www.medplusmart.com/']),
  merchant('practo', 'Practo', 'health', ['practo'], ['https://www.practo.com/']),
  merchant('wellness-forever', 'Wellness Forever', 'health', ['wellness forever'], ['https://www.wellnessforever.com/']),
  merchant('apollo-hospitals', 'Apollo Hospitals', 'health', ['apollo hospitals', 'apollo hospitals enterprise'], ['https://www.apollohospitals.com/']),
  merchant('cult-fit', 'cult.fit', null, ['curefit', 'cure fit', 'cult fit'], ['https://www.cult.fit/'], { caution: 'Gym memberships, food and health services share this company.' }),
  merchant('prime-video', 'Prime Video', 'entertainment', ['prime video', 'primevideo'], ['https://www.primevideo.com/']),
  merchant('youtube', 'YouTube', 'entertainment', ['youtube', 'youtube premium'], ['https://www.youtube.com/premium']),
  // Software subscriptions are recurring bills; streaming stays under entertainment.
  merchant('openai', 'OpenAI', 'bills', ['openai', 'open ai'], ['https://openai.com/policies/terms-of-use/']),
  merchant('anthropic', 'Anthropic', 'bills', ['anthropic'], ['https://www.anthropic.com/legal/consumer-terms']),
  merchant('microsoft', 'Microsoft', 'bills', ['microsoft'], ['https://www.microsoft.com/en-in/']),
  merchant('adobe', 'Adobe', 'bills', [{ value: 'adobe', mode: 'exact' }, 'adobe systems'], ['https://www.adobe.com/in/']),
  merchant('google-one', 'Google One', 'bills', ['google one'], ['https://one.google.com/']),
  merchant('google-play', 'Google Play', null, ['google play'], ['https://play.google.com/'], { caution: 'Apps, games and subscriptions have different spending purposes.' }),
  merchant('zee5', 'ZEE5', 'entertainment', ['zee5', 'zee entertainment'], ['https://www.zee5.com/']),
  merchant('jiosaavn', 'JioSaavn', 'entertainment', ['jiosaavn', 'saavn'], ['https://www.jiosaavn.com/']),
  merchant('gaana', 'Gaana', 'entertainment', [{ value: 'gaana', mode: 'exact' }, 'gaana com', 'gaana plus'], ['https://gaana.com/']),
  // Telecom, television and broadband.
  merchant('bsnl', 'BSNL', 'bills', ['bsnl', 'bharat sanchar nigam'], ['https://www.bsnl.co.in/']),
  merchant('mtnl', 'MTNL', 'bills', ['mtnl', 'mahanagar telephone nigam'], ['https://www.mtnl.in/']),
  merchant('tata-play', 'Tata Play', 'bills', ['tata play', 'tata sky'], ['https://www.tataplay.com/']),
  merchant('dish-tv', 'Dish TV', 'bills', ['dish tv', 'dishtv'], ['https://www.dishtv.in/']),
  merchant('sun-direct', 'Sun Direct', 'bills', ['sun direct'], ['https://www.sundirect.in/']),
  merchant('act-fibernet', 'ACT Fibernet', 'bills', ['act fibernet', 'atria convergence'], ['https://www.actcorp.in/']),
  merchant('hathway', 'Hathway', 'bills', ['hathway'], ['https://www.hathway.com/']),
  merchant('excitel', 'Excitel', 'bills', ['excitel', 'excitel broadband'], ['https://www.excitel.com/']),
  // Piped gas.
  merchant('mahanagar-gas', 'Mahanagar Gas', 'bills', ['mahanagar gas'], ['https://www.mahanagargas.com/']),
  merchant('igl', 'Indraprastha Gas', 'bills', ['indraprastha gas', { value: 'igl', mode: 'exact' }], ['https://www.iglonline.net/']),
  merchant('adani-total-gas', 'Adani Total Gas', 'bills', ['adani total gas'], ['https://www.adanigas.com/']),
  merchant('gujarat-gas', 'Gujarat Gas', 'bills', ['gujarat gas'], ['https://www.gujaratgas.com/']),
  merchant('torrent-gas', 'Torrent Gas', 'bills', ['torrent gas'], ['https://www.torrentgas.com/']),
  // Electricity distribution companies, by legal name and acronym.
  discom('bescom', 'BESCOM', ['bangalore electricity supply'], 'https://bescom.karnataka.gov.in/'),
  discom('mescom', 'MESCOM', ['mangalore electricity supply'], 'https://mescom.karnataka.gov.in/'),
  discom('hescom', 'HESCOM', ['hubli electricity supply'], 'https://hescom.karnataka.gov.in/'),
  discom('gescom', 'GESCOM', ['gulbarga electricity supply'], 'https://gescom.karnataka.gov.in/'),
  discom('cesc-mysore', 'CESC Mysore', ['chamundeshwari electricity supply', 'cesc mysore'], 'https://cescmysore.karnataka.gov.in/', []),
  discom('tgspdcl', 'TGSPDCL', ['southern power distribution company of telangana', 'tsspdcl'], 'https://www.tgsouthernpower.org/'),
  discom('tgnpdcl', 'TGNPDCL', ['northern power distribution company of telangana', 'tsnpdcl'], 'https://tgnpdcl.com/'),
  discom('apspdcl', 'APSPDCL', ['southern power distribution company of andhra pradesh', 'southern power distribution company of ap'], 'https://www.apspdcl.in/'),
  discom('apepdcl', 'APEPDCL', ['eastern power distribution company of andhra pradesh', 'eastern power distribution company of ap'], 'https://www.apeasternpower.com/'),
  discom('apcpdcl', 'APCPDCL', ['central power distribution company of andhra pradesh', 'central power distribution company of ap'], 'https://www.apcpdcl.in/'),
  discom('msedcl', 'MSEDCL', ['maharashtra state electricity distribution', 'mahavitaran', 'mahadiscom'], 'https://www.mahadiscom.in/'),
  discom('adani-electricity', 'Adani Electricity', ['adani electricity mumbai', 'adani electricity'], 'https://www.adanielectricity.com/', ['aeml']),
  discom('tata-power', 'Tata Power', ['tata power company'], 'https://www.tatapower.com/', ['tata power']),
  discom('tata-power-ddl', 'Tata Power-DDL', ['tata power delhi distribution', 'tata power delhi', 'tata power ddl'], 'https://www.tatapower-ddl.com/', ['tpddl']),
  discom('bses-rajdhani', 'BSES Rajdhani', ['bses rajdhani'], 'https://www.bsesdelhi.com/', ['brpl']),
  discom('bses-yamuna', 'BSES Yamuna', ['bses yamuna'], 'https://www.bsesdelhi.com/', ['bypl']),
  discom('best', 'BEST', ['brihanmumbai electric supply', 'best undertaking'], 'https://www.bestundertaking.com/', []),
  discom('cesc', 'CESC', ['calcutta electric supply'], 'https://www.cesc.co.in/'),
  discom('wbsedcl', 'WBSEDCL', ['west bengal state electricity distribution'], 'https://www.wbsedcl.in/'),
  discom('tnpdcl', 'TNPDCL', ['tamil nadu power distribution', 'tamil nadu generation and distribution'], 'https://www.tnebltd.gov.in/', ['tnpdcl', 'tangedco', 'tneb']),
  discom('kseb', 'KSEB', ['kerala state electricity board'], 'https://kseb.in/', ['kseb', 'ksebl']),
  discom('uppcl', 'UPPCL', ['uttar pradesh power corporation'], 'https://www.uppcl.org/'),
  discom('pvvnl', 'PVVNL', ['paschimanchal vidyut vitran'], 'https://www.uppcl.org/'),
  discom('mvvnl', 'MVVNL', ['madhyanchal vidyut vitran'], 'https://www.uppcl.org/'),
  discom('dvvnl', 'DVVNL', ['dakshinanchal vidyut vitran'], 'https://www.uppcl.org/'),
  discom('puvvnl', 'PuVVNL', ['purvanchal vidyut vitran'], 'https://www.uppcl.org/'),
  discom('kesco', 'KESCo', ['kanpur electricity supply'], 'https://www.kesco.co.in/'),
  discom('npcl', 'Noida Power', ['noida power company'], 'https://www.noidapower.com/'),
  discom('jvvnl', 'JVVNL', ['jaipur vidyut vitran'], 'https://energy.rajasthan.gov.in/'),
  discom('avvnl', 'AVVNL', ['ajmer vidyut vitran'], 'https://energy.rajasthan.gov.in/'),
  discom('jdvvnl', 'JdVVNL', ['jodhpur vidyut vitran'], 'https://energy.rajasthan.gov.in/'),
  discom('mpez', 'MP East Zone', ['mp poorv kshetra vidyut vitaran', 'madhya pradesh poorv kshetra vidyut vitaran'], 'https://mpez.co.in/', ['mpez']),
  discom('mpcz', 'MP Central Zone', ['mp madhya kshetra vidyut vitaran', 'madhya pradesh madhya kshetra vidyut vitaran'], 'https://portal.mpcz.in/', ['mpcz', 'mpmkvvcl']),
  discom('mpwz', 'MP West Zone', ['mp paschim kshetra vidyut vitaran', 'madhya pradesh paschim kshetra vidyut vitaran'], 'https://mpwz.co.in/', ['mpwz']),
  discom('pspcl', 'PSPCL', ['punjab state power corporation'], 'https://www.pspcl.in/'),
  discom('uhbvn', 'UHBVN', ['uttar haryana bijli vitran'], 'https://www.uhbvn.org.in/', ['uhbvn', 'uhbvnl']),
  discom('dhbvn', 'DHBVN', ['dakshin haryana bijli vitran'], 'https://www.dhbvn.org.in/', ['dhbvn', 'dhbvnl']),
  discom('tpcodl', 'TPCODL', ['tp central odisha distribution'], 'https://www.tpcentralodisha.com/'),
  discom('tpsodl', 'TPSODL', ['tp southern odisha distribution'], 'https://www.tpsouthernodisha.com/'),
  discom('tpwodl', 'TPWODL', ['tp western odisha distribution'], 'https://www.tpwesternodisha.com/'),
  discom('tpnodl', 'TPNODL', ['tp northern odisha distribution'], 'https://www.tpnodl.com/'),
  discom('nbpdcl', 'NBPDCL', ['north bihar power distribution'], 'https://www.nbpdcl.co.in/'),
  discom('sbpdcl', 'SBPDCL', ['south bihar power distribution'], 'https://www.sbpdcl.co.in/'),
  discom('cspdcl', 'CSPDCL', ['chhattisgarh state power distribution'], 'https://www.cspdcl.co.in/'),
  discom('upcl', 'UPCL', ['uttarakhand power corporation'], 'https://www.upcl.org/'),
  discom('hpsebl', 'HPSEBL', ['himachal pradesh state electricity board'], 'https://www.hpseb.in/', ['hpsebl', 'hpseb']),
  discom('jbvnl', 'JBVNL', ['jharkhand bijli vitran nigam'], 'https://jbvnl.co.in/'),
  discom('apdcl', 'APDCL', ['assam power distribution company'], 'https://www.apdcl.org/'),
  discom('torrent-power', 'Torrent Power', ['torrent power'], 'https://www.torrentpower.com/', []),
  discom('dgvcl', 'DGVCL', ['dakshin gujarat vij'], 'https://www.dgvcl.com/'),
  discom('mgvcl', 'MGVCL', ['madhya gujarat vij'], 'https://www.mgvcl.com/'),
  discom('pgvcl', 'PGVCL', ['paschim gujarat vij'], 'https://www.pgvcl.com/'),
  discom('ugvcl', 'UGVCL', ['uttar gujarat vij'], 'https://www.ugvcl.com/'),
  discom('ndmc', 'NDMC', ['new delhi municipal council'], 'https://www.ndmc.gov.in/', []),
  discom('tsecl', 'TSECL', ['tripura state electricity corporation'], 'https://www.tsecl.in/'),
  discom('mepdcl', 'MePDCL', ['meghalaya power distribution'], 'https://www.meecl.nic.in/'),
  discom('goa-electricity', 'Goa Electricity Department', ['goa electricity department', 'electricity department goa'], 'https://www.goaelectricity.gov.in/', []),
]
