import {
  Apple, Banana, Beef, Beer, CakeSlice, Candy, Citrus, Coffee, CookingPot, Cookie, Croissant, CupSoda, Donut, Drumstick,
  EggFried, Fish, GlassWater, Grape, Hamburger, IceCreamCone, Milk, Pizza, Salad, Sandwich, Shrimp, Soup, Utensils, Wine,
  type LucideIcon,
} from 'lucide-react'

// A quick visual guess for a meal without a photo, from words in its name and items.
// Food rules run before drink rules, so "kaya toast with kopi" shows toast.

type Rule = [RegExp, LucideIcon]
export type FoodKind = 'drink' | 'food'

const FOOD: Rule[] = [
  [/burger/, Hamburger],
  [/pizza/, Pizza],
  [/sandwich|toast|wrap|bagel|kaya|sub\b/, Sandwich],
  [/salad|poke|greens/, Salad],
  [/curry|stew|rendang|bak kut teh|hotpot|hot pot/, CookingPot],
  [/rice|nasi|biryani|briyani|bowl|\bdon\b|bibimbap|congee|porridge|noodle|\bmee\b|ramen|laksa|pho\b|udon|soba|kway teow|bee hoon|pasta|spaghetti|soup|fishball|yong tau foo|dumpling/, Soup],
  [/prawn|shrimp/, Shrimp],
  [/fish|salmon|tuna|sushi|sashimi|cod\b/, Fish],
  [/chicken|wing|drumstick|thigh|turkey/, Drumstick],
  [/beef|steak|pork|lamb|mutton|char siu|bacon|ham\b/, Beef],
  [/egg|omelette|omelet/, EggFried],
  [/ice cream|gelato|froyo/, IceCreamCone],
  [/cookie|biscuit/, Cookie],
  [/donut|doughnut/, Donut],
  [/croissant|pastry|bread|bun\b|muffin|waffle|pancake/, Croissant],
  [/cake|kueh|kuih|tart|pie\b/, CakeSlice],
  [/chocolate|candy|sweet|dessert/, Candy],
  [/banana/, Banana],
  [/orange|lemon|lime|citrus|mandarin/, Citrus],
  [/grape|berr/, Grape],
  [/apple|fruit|pear|mango|papaya|melon/, Apple],
]
const DRINK: Rule[] = [
  [/protein shake|whey|shake|smoothie|yogh?urt|milk|milo|horlicks/, Milk],
  [/juice|soda|coke|cola|bubble|boba|soft drink|100 ?plus|isotonic|sprite|lemonade|kombucha/, CupSoda],
  [/kopi|coffee|latte|espresso|americano|cappuccino|flat white|mocha|\bteh\b|\btea\b|chai|matcha/, Coffee],
  [/beer|lager|\bale\b/, Beer],
  [/wine|prosecco|champagne/, Wine],
  [/water/, GlassWater],
]

export function foodIcon(title: string, items: string[] = []): { Icon: LucideIcon; kind: FoodKind } {
  // Title first, then items, so the name you gave the meal decides.
  for (const text of [title.toLowerCase(), items.join(' ').toLowerCase()]) {
    if (!text) continue
    const food = FOOD.find(([re]) => re.test(text))
    if (food) return { Icon: food[1], kind: 'food' }
    const drink = DRINK.find(([re]) => re.test(text))
    if (drink) return { Icon: drink[1], kind: 'drink' }
  }
  return { Icon: Utensils, kind: 'food' }
}
