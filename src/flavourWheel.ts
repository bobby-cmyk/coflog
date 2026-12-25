type FlavourSection = { name: string; notes: string[] }

export type FlavourGroup = {
  name: string
  color: string
  notes: string[]
  sections: FlavourSection[]
}

// The 2016 SCA/WCR Coffee Taster's Flavor Wheel. Levels that only repeat their parent's name are collapsed.
// Saved notes are "Category" or "Category: Note", so renaming an entry needs an alias in normalizeTastingNote.
export const flavourGroups: FlavourGroup[] = [
  { name: 'Floral', color: '#c69bd1', notes: ['Black Tea', 'Chamomile', 'Rose', 'Jasmine'], sections: [] },
  { name: 'Fruity', color: '#f5bc63', notes: [], sections: [
    { name: 'Berry', notes: ['Blackberry', 'Raspberry', 'Blueberry', 'Strawberry'] },
    { name: 'Dried Fruit', notes: ['Raisin', 'Prune'] },
    { name: 'Other Fruit', notes: ['Coconut', 'Cherry', 'Pomegranate', 'Pineapple', 'Grape', 'Apple', 'Peach', 'Pear'] },
    { name: 'Citrus Fruit', notes: ['Grapefruit', 'Orange', 'Lemon', 'Lime'] },
  ] },
  { name: 'Sour/Fermented', color: '#e98575', notes: [], sections: [
    { name: 'Sour', notes: ['Sour Aromatics', 'Acetic Acid', 'Butyric Acid', 'Isovaleric Acid', 'Citric Acid', 'Malic Acid'] },
    { name: 'Alcohol/Fermented', notes: ['Winey', 'Whiskey', 'Fermented', 'Overripe'] },
  ] },
  { name: 'Green/Vegetative', color: '#87a67c', notes: ['Olive Oil', 'Raw', 'Under-ripe', 'Peapod', 'Fresh', 'Dark Green', 'Vegetative', 'Hay-like', 'Herb-like', 'Beany'], sections: [] },
  { name: 'Other', color: '#7fa7ab', notes: [], sections: [
    { name: 'Papery/Musty', notes: ['Stale', 'Cardboard', 'Papery', 'Woody', 'Moldy/Damp', 'Musty/Dusty', 'Musty/Earthy', 'Animalic', 'Meaty/Brothy', 'Phenolic'] },
    { name: 'Chemical', notes: ['Bitter', 'Salty', 'Medicinal', 'Petroleum', 'Skunky', 'Rubber'] },
  ] },
  { name: 'Roasted', color: '#b89270', notes: ['Pipe Tobacco', 'Tobacco'], sections: [
    { name: 'Burnt', notes: ['Acrid', 'Ashy', 'Smoky', 'Brown Roast'] },
    { name: 'Cereal', notes: ['Grain', 'Malt'] },
  ] },
  { name: 'Spices', color: '#cb7655', notes: ['Pungent', 'Pepper'], sections: [
    { name: 'Brown Spice', notes: ['Anise', 'Nutmeg', 'Cinnamon', 'Clove'] },
  ] },
  { name: 'Nutty/Cocoa', color: '#ab7e5b', notes: [], sections: [
    { name: 'Nutty', notes: ['Peanuts', 'Hazelnut', 'Almond'] },
    { name: 'Cocoa', notes: ['Chocolate', 'Dark Chocolate'] },
  ] },
  { name: 'Sweet', color: '#df9b68', notes: ['Vanilla', 'Vanillin', 'Overall Sweet', 'Sweet Aromatics'], sections: [
    { name: 'Brown Sugar', notes: ['Molasses', 'Maple Syrup', 'Caramelized', 'Honey'] },
  ] },
]

export function flavourValue(group: FlavourGroup, note: string): string {
  return `${group.name}: ${note}`
}

export function getGroupSelections(group: FlavourGroup, selected: readonly string[]): string[] {
  return selected.filter((value) => value === group.name || value.startsWith(`${group.name}: `))
}

export function tastingNoteLabel(note: string): string {
  const separator = note.indexOf(': ')
  if (separator === -1) return note
  const category = note.slice(0, separator)
  const label = note.slice(separator + 2)
  return category === 'Main Tastes' || category === 'Main Tastes (2)' ? `${label} (main taste)` : label
}

// Older entries with no equivalent on the wheel are left as they are: they still display and can be removed.
export function normalizeTastingNote(note: string): string {
  return note.replace(/^Main Tastes \(2\): /, 'Main Tastes: ').replace(/^Spice(?=$|: )/, 'Spices')
}
