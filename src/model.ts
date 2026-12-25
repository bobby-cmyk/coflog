export type CoffeeBean = {
  id: string
  name: string
  roaster: string
  country: string
  region: string
  process: string
  elevationMin?: number
  elevationMax?: number
  varietals: string[]
  notes: string[]
  farm: string
  remarks: string
  price?: number
  weightG?: number
  remainingG?: number
  finished: boolean
  storage: string
  roastedAt?: string
  purchasedAt?: string
  color: string
  addedAt?: string
}

export type WaterProduct = {
  id: string
  name: string
  description?: string
  addedAt?: string
}

export type Recipe = {
  id: string
  name: string
  description: string
  instructions: string
  addedAt?: string
}

export type EquipmentItem = {
  id: string
  type: string
  name: string
  retired?: boolean
  price?: number
  purchasedAt?: string
  addedAt?: string
}

export type EquipmentProfile = {
  id: string
  name: string
  equipmentIds: string[]
  addedAt?: string
}

export const TASTING_ATTRIBUTES = [
  { key: 'fragrance', label: 'Fragrance', hint: 'Dry grounds' },
  { key: 'aroma', label: 'Aroma', hint: 'After adding water' },
  { key: 'acidity', label: 'Acidity', hint: '' },
  { key: 'sweetness', label: 'Sweetness', hint: '' },
  { key: 'body', label: 'Body', hint: '' },
  { key: 'finish', label: 'Finish', hint: '' },
] as const

export type TastingAttribute = typeof TASTING_ATTRIBUTES[number]['key']

export type AttributeTasting = {
  intensity?: number
  quality?: number
  note?: string
}

export type Tasting = Partial<Record<TastingAttribute, AttributeTasting>>

export type Brew = {
  id: string
  brewedAt: string
  beanId: string
  waterId: string
  recipeId: string
  profileId: string
  beansG: number
  waterG: number
  temperatureC: number
  drawdownSeconds: number | null
  grindSize: number | null
  notes: string[]
  comments: string
  /** Legacy 1–5 star rating; 0 when unrated. Read scores through getBrewScore. */
  rating: number
  /** Overall score out of 10, in steps of 0.5. */
  score?: number
  tasting?: Tasting
  nextSteps: string
}

export type CupKey = 'a' | 'b'

export type Comparison = {
  id: string
  createdAt: string
  /** Cup A, then cup B. */
  brewIds: [string, string]
}

export type TemperatureUnit = 'C' | 'F'

export type AppData = {
  currency: string
  temperatureUnit: TemperatureUnit
  beans: CoffeeBean[]
  waters: WaterProduct[]
  recipes: Recipe[]
  equipment: EquipmentItem[]
  profiles: EquipmentProfile[]
  brews: Brew[]
  comparisons: Comparison[]
  lastUsedRecipeId: string
  lastUsedProfileId: string
  lastUsedBeanId: string
  lastUsedWaterId: string
}

export function initialData(): AppData {
  return {
    currency: 'SGD',
    temperatureUnit: 'C',
    beans: [],
    waters: [],
    recipes: [],
    equipment: [],
    profiles: [],
    brews: [],
    comparisons: [],
    lastUsedRecipeId: '',
    lastUsedProfileId: '',
    lastUsedBeanId: '',
    lastUsedWaterId: '',
  }
}
