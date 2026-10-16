/** Public merchant facts only. Personal payees and learned aliases stay in SQLite. */
export const MERCHANT_CATALOG_VERSION = 5
export const MERCHANT_CATALOG_REVIEWED_AT = '2026-10-16'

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
} as const
export type MerchantCategoryKey = keyof typeof ENRICHMENT_CATEGORIES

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
}

function merchant(
  id: string, name: string, category: MerchantCategoryKey | null,
  aliases: readonly (string | MerchantAlias)[], sources: readonly string[],
  extra: Partial<Pick<MerchantRecord, 'role' | 'caution'>> = {},
): MerchantRecord {
  return { id: `merchant:${id}`, name, category, aliases: aliases.map(alias => typeof alias === 'string' ? { value: alias } : alias), sources, role: 'merchant', ...extra }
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
  merchant('eternal', 'Eternal', null, [{ value: 'eternal', mode: 'exact' }, 'eternal limited'], eternal, { role: 'group', caution: 'The parent operates Zomato, Blinkit, District, and Hyperpure.' }),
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
  merchant('bigbasket', 'BigBasket', 'groceries', ['bigbasket', 'big basket', 'innovative retail concepts', { value: 'innovative retail', mode: 'exact' }, 'supermarket grocery supplies'], ['https://www.bigbasket.com/fp/web/b2b-about-us/', 'https://www.bigbasket.com/fp/web/b2b-privacy-policy/']),
  merchant('zepto', 'Zepto', null, ['zepto', 'zepto marketplace'], ['https://www.zepto.com/s/terms-of-service'], { caution: 'Grocery and cafe services share this brand.' }),
  merchant('zepto-groceries', 'Zepto Groceries', 'groceries', ['zepto groceries', 'zepto grocery'], ['https://www.zepto.com/s/terms-of-service']),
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
  merchant('iccl', 'Indian Clearing Corporation', null, ['indian clearing corporation', { value: 'indian clearing corp', mode: 'prefix' }],
    ['https://www.bseindia.com/markets/MarketInfo/DownloadAttach.aspx?attachedId=5ce7c620-5aa6-4ccc-9edc-97daae6552d3&id=20250429-49'],
    { caution: 'Remember the type you choose for these payments; the payee name alone does not set the transaction type.' }),
]
