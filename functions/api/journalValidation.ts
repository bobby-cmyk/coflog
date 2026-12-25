import { TASTING_ATTRIBUTES } from '../../src/model'
import type { AppData, Brew, CoffeeBean, EquipmentItem, EquipmentProfile, Recipe, WaterProduct } from '../../src/model'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasStringFields(record: Record<string, unknown>, fields: string[]) {
  return fields.every((field) => typeof record[field] === 'string')
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isOptionalString(value: unknown) {
  return value === undefined || typeof value === 'string'
}

function isOptionalNumber(value: unknown) {
  return value === undefined || isFiniteNumber(value)
}

function isCoffeeBean(value: unknown): value is CoffeeBean {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'name', 'roaster', 'country', 'region', 'process', 'farm', 'remarks', 'storage', 'color']) &&
    isOptionalString(value.roastedAt) &&
    isOptionalString(value.purchasedAt) &&
    isOptionalString(value.addedAt) &&
    isOptionalNumber(value.elevationMin) &&
    isOptionalNumber(value.elevationMax) &&
    isOptionalNumber(value.price) &&
    isOptionalNumber(value.weightG) &&
    isOptionalNumber(value.remainingG) &&
    (value.weightG === undefined ? value.remainingG === undefined : isFiniteNumber(value.remainingG)) &&
    typeof value.finished === 'boolean' &&
    isStringArray(value.varietals) &&
    isStringArray(value.notes)
}

function isWaterProduct(value: unknown): value is WaterProduct {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'name']) &&
    isOptionalString(value.description) &&
    isOptionalString(value.addedAt)
}

function isRecipe(value: unknown): value is Recipe {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'name', 'description', 'instructions']) &&
    isOptionalString(value.addedAt)
}

function isEquipmentItem(value: unknown): value is EquipmentItem {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'type', 'name']) &&
    (value.retired === undefined || typeof value.retired === 'boolean') &&
    isOptionalNumber(value.price) &&
    isOptionalString(value.purchasedAt) &&
    isOptionalString(value.addedAt)
}

function isEquipmentProfile(value: unknown): value is EquipmentProfile {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'name']) &&
    isStringArray(value.equipmentIds) &&
    isOptionalString(value.addedAt)
}

function isComparison(value: unknown) {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'createdAt']) &&
    isStringArray(value.brewIds) && value.brewIds.length === 2
}

function isOptionalLevel(value: unknown) {
  return value === undefined || (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 5)
}

function isOptionalScore(value: unknown) {
  return value === undefined || (isFiniteNumber(value) && value >= 0 && value <= 10 && Number.isInteger(value * 2))
}

function isOptionalTasting(value: unknown) {
  if (value === undefined) return true
  if (!isRecord(value)) return false
  return TASTING_ATTRIBUTES.every(({ key }) => {
    const attribute = value[key]
    return attribute === undefined || (isRecord(attribute) &&
      isOptionalLevel(attribute.intensity) &&
      isOptionalLevel(attribute.quality) &&
      isOptionalString(attribute.note))
  })
}

function isBrew(value: unknown): value is Brew {
  return isRecord(value) &&
    hasStringFields(value, ['id', 'brewedAt', 'beanId', 'waterId', 'recipeId', 'profileId', 'comments', 'nextSteps']) &&
    isFiniteNumber(value.beansG) &&
    isFiniteNumber(value.waterG) &&
    isFiniteNumber(value.temperatureC) &&
    (value.drawdownSeconds === null || isFiniteNumber(value.drawdownSeconds)) &&
    (value.grindSize === null || isFiniteNumber(value.grindSize)) &&
    isFiniteNumber(value.rating) &&
    isStringArray(value.notes) &&
    isOptionalScore(value.score) &&
    isOptionalTasting(value.tasting)
}

export function isAppData(value: unknown): value is AppData {
  if (!isRecord(value)) return false

  return (
    typeof value.currency === 'string' &&
    (value.temperatureUnit === 'C' || value.temperatureUnit === 'F') &&
    Array.isArray(value.beans) &&
    value.beans.every(isCoffeeBean) &&
    Array.isArray(value.waters) &&
    value.waters.every(isWaterProduct) &&
    Array.isArray(value.recipes) &&
    value.recipes.every(isRecipe) &&
    Array.isArray(value.equipment) &&
    value.equipment.every(isEquipmentItem) &&
    Array.isArray(value.profiles) &&
    value.profiles.every(isEquipmentProfile) &&
    Array.isArray(value.brews) &&
    value.brews.every(isBrew) &&
    (value.comparisons === undefined || (Array.isArray(value.comparisons) && value.comparisons.every(isComparison))) &&
    ['lastUsedRecipeId', 'lastUsedProfileId', 'lastUsedBeanId', 'lastUsedWaterId'].every(
      (key) => typeof value[key] === 'string',
    )
  )
}
