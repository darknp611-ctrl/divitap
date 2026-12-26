// Category table and keyword detection, ported from the Add Expense mockup.
// Colours come from design tokens (`tokens.categories`), icons are Material icon names.
import type { IconName } from '../components/Icon';

export type CategoryKey =
  | 'entertainment'
  | 'food'
  | 'home'
  | 'life'
  | 'transport'
  | 'utilities'
  | 'uncategorized';

export interface SubCategory {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly keywords: readonly string[];
}

export interface Category {
  readonly key: CategoryKey;
  readonly label: string;
  readonly subs: readonly SubCategory[];
}

const sub = (key: string, label: string, icon: IconName, keywords: string[] = []): SubCategory => ({
  key,
  label,
  icon,
  keywords,
});

export const CATEGORIES: readonly Category[] = [
  {
    key: 'entertainment',
    label: 'Entertainment',
    subs: [
      sub('games', 'Games', 'sports-esports', ['steam', 'playstation', 'ps5', 'xbox', 'nintendo', 'game', 'gaming', 'arcade', 'bowling']),
      sub('movies', 'Movies', 'movie', ['cineplex', 'cinema', 'movie', 'theater', 'theatre', 'netflix', 'disney', 'hulu', 'prime video', 'film']),
      sub('music', 'Music', 'music-note', ['spotify', 'apple music', 'concert', 'ticketmaster', 'music', 'gig', 'festival']),
      sub('sports', 'Sports', 'sports-soccer', ['stadium', 'arena', 'gym', 'fitness', 'league', 'sports', 'soccer', 'basketball', 'tennis', 'golf', 'ski']),
      sub('other', 'Other', 'theater-comedy', ['museum', 'zoo', 'tickets', 'entertainment', 'party']),
    ],
  },
  {
    key: 'food',
    label: 'Food & Drink',
    subs: [
      sub('groceries', 'Groceries', 'local-grocery-store', ['walmart', 'costco', 'loblaws', 'sobeys', 'no frills', 'freshco', 'whole foods', 'trader joe', 'grocery', 'groceries', 'supermarket', 'produce', 'milk', 'bread', 'eggs', 'fruit', 'veggies', 'snacks']),
      sub('food', 'Food', 'restaurant', ['uber eats', 'ubereats', 'doordash', 'skipthedishes', 'cafe', 'coffee', 'latte', 'tea', 'boba', 'matcha', 'starbucks', 'tim hortons', 'restaurant', 'dinner', 'lunch', 'breakfast', 'brunch', 'pizza', 'burger', 'sushi', 'taco', 'chipotle', 'mcdonald', 'takeout', 'food', 'meal', 'eat']),
      sub('liquor', 'Liquor', 'local-bar', ['lcbo', 'wine', 'beer', 'liquor', 'cocktail', 'drinks', 'pub', 'bar', 'whiskey', 'vodka']),
      sub('other', 'Other', 'fastfood', ['bakery', 'dessert', 'ice cream', 'donut']),
    ],
  },
  {
    key: 'home',
    label: 'Home',
    subs: [
      sub('electronics', 'Electronics', 'devices', ['best buy', 'apple store', 'electronics', 'laptop', 'monitor', 'charger', 'cable', 'headphones', 'speaker', 'tv']),
      sub('furniture', 'Furniture', 'chair', ['ikea', 'wayfair', 'furniture', 'sofa', 'couch', 'desk', 'chair', 'bed', 'mattress', 'table']),
      sub('supplies', 'Household supplies', 'cleaning-services', ['home depot', 'canadian tire', 'supplies', 'detergent', 'soap', 'toilet paper', 'paper towel', 'trash bag']),
      sub('maintenance', 'Maintenance', 'build', ['repair', 'plumber', 'electrician', 'maintenance', 'handyman', 'paint', 'hardware']),
      sub('mortgage', 'Mortgage', 'home', ['mortgage']),
      sub('pets', 'Pets', 'pets', ['petsmart', 'pet food', 'dog', 'cat', 'vet', 'pet']),
      sub('rent', 'Rent', 'home', ['rent', 'landlord', 'apartment', 'lease']),
      sub('services', 'Services', 'handyman', ['service', 'lawn', 'snow', 'moving']),
      sub('other', 'Other', 'cottage', ['decor', 'kitchen', 'bedding', 'cabin']),
    ],
  },
  {
    key: 'life',
    label: 'Life',
    subs: [
      sub('childcare', 'Childcare', 'child-care', ['daycare', 'childcare', 'babysitter', 'diapers']),
      sub('clothing', 'Clothing', 'checkroom', ['uniqlo', 'zara', 'nike', 'adidas', 'h&m', 'clothing', 'clothes', 'shirt', 'shoes', 'jacket', 'jeans', 'dress']),
      sub('education', 'Education', 'school', ['tuition', 'bookstore', 'course', 'udemy', 'coursera', 'school', 'textbook', 'books']),
      sub('gifts', 'Gifts', 'card-giftcard', ['gift', 'present', 'florist', 'flowers', 'birthday']),
      sub('insurance', 'Insurance', 'verified-user', ['insurance', 'geico', 'intact', 'policy']),
      sub('medical', 'Medical', 'medical-services', ['shoppers drug', 'pharmacy', 'clinic', 'doctor', 'dentist', 'hospital', 'medical', 'medicine', 'prescription', 'therapy']),
      sub('taxes', 'Taxes', 'receipt-long', ['tax', 'taxes', 'cra', 'irs']),
      sub('other', 'Other', 'favorite', ['salon', 'haircut', 'spa', 'donation', 'charity']),
    ],
  },
  {
    key: 'transport',
    label: 'Transportation',
    subs: [
      sub('bicycle', 'Bicycle', 'pedal-bike', ['bike', 'bicycle', 'scooter', 'bixi']),
      sub('bus', 'Bus', 'directions-bus', ['bus', 'greyhound', 'megabus', 'coach']),
      sub('train', 'Train', 'train', ['via rail', 'ttc', 'subway', 'go train', 'train', 'transit', 'presto']),
      sub('car', 'Car', 'directions-car', ['car wash', 'car rental', 'toll', 'auto', 'car', 'oil change', 'tire']),
      sub('gas', 'Gas/fuel', 'local-gas-station', ['shell', 'esso', 'petro', 'chevron', 'gas', 'fuel', 'petrol', 'diesel', 'ev charging']),
      sub('hotel', 'Hotel', 'hotel', ['hotel', 'airbnb', 'vrbo', 'marriott', 'hilton', 'hostel', 'stay']),
      sub('parking', 'Parking', 'local-parking', ['parking', 'green p', 'garage', 'valet']),
      sub('plane', 'Plane', 'flight', ['air canada', 'westjet', 'delta', 'united', 'flight', 'airline', 'airport', 'plane', 'baggage']),
      sub('taxi', 'Taxi', 'local-taxi', ['uber', 'lyft', 'taxi', 'cab', 'ride', 'rideshare']),
      sub('other', 'Other', 'commute', ['ferry', 'commute', 'trip', 'travel']),
    ],
  },
  {
    key: 'utilities',
    label: 'Utilities',
    subs: [
      sub('cleaning', 'Cleaning', 'cleaning-services', ['cleaning', 'maid', 'laundry', 'dry clean']),
      sub('electricity', 'Electricity', 'bolt', ['hydro', 'electric', 'electricity', 'power', 'energy']),
      sub('heat', 'Heat', 'local-fire-department', ['enbridge', 'heating', 'heat', 'furnace']),
      sub('trash', 'Trash', 'delete', ['trash', 'waste', 'garbage', 'recycling']),
      sub('tv', 'TV', 'tv', ['cable', 'tv', 'television']),
      sub('phone', 'Phone', 'phone-android', ['rogers', 'bell', 'telus', 'fido', 'koodo', 'verizon', 'at&t', 'phone', 'mobile', 'cell']),
      sub('internet', 'Internet', 'wifi', ['internet', 'fiber', 'fibre', 'wifi', 'broadband']),
      sub('water', 'Water', 'water-drop', ['water bill', 'water']),
      sub('other', 'Other', 'electrical-services', ['bill', 'utility', 'utilities']),
    ],
  },
  {
    key: 'uncategorized',
    label: 'Uncategorized',
    subs: [sub('general', 'General', 'receipt')],
  },
];

export interface CategoryMatch {
  readonly category: Category;
  readonly sub: SubCategory;
}

const GENERAL: CategoryMatch = {
  category: CATEGORIES[CATEGORIES.length - 1],
  sub: CATEGORIES[CATEGORIES.length - 1].subs[0],
};

// Short keywords (<= 3 chars) must match whole words ("tv" must not match "starting").
function matches(lower: string, kw: string): boolean {
  if (kw.length <= 3 && /^[a-z0-9]+$/i.test(kw)) {
    return new RegExp(`\\b${kw}\\b`, 'i').test(lower);
  }
  return lower.includes(kw);
}

export function detectCategory(text: string | null | undefined): CategoryMatch {
  const lower = (text ?? '').toLowerCase();
  if (!lower.trim()) return GENERAL;
  for (const category of CATEGORIES) {
    for (const s of category.subs) {
      if (s.keywords.some((k) => matches(lower, k))) return { category, sub: s };
    }
  }
  return GENERAL;
}

/** Finds a category by its saved label ("Food & Drink", "Utilities"); falls back to keyword detection. */
export function categoryFromLabel(label: string | null | undefined, fallbackText?: string): CategoryMatch {
  const found = CATEGORIES.find((c) => c.label.toLowerCase() === (label ?? '').toLowerCase());
  if (found && found.key !== 'uncategorized') return { category: found, sub: found.subs[0] };
  return detectCategory(fallbackText ?? label);
}
