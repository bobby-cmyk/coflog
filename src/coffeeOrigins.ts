export const coffeeOriginRegions: Record<string, string[]> = {
  Bolivia: ['Caranavi', 'Yungas'],
  Brazil: ['Cerrado Mineiro', 'Chapada Diamantina', 'Matas de Minas', 'Mogiana', 'Sul de Minas'],
  Burundi: ['Bubanza', 'Gitega', 'Kayanza', 'Ngozi'],
  Cameroon: ['Boyo', 'Bui', 'Mezam'],
  China: ['Baoshan', 'Dehong', 'Pu’er', 'Yunnan'],
  Colombia: ['Antioquia', 'Cauca', 'Huila', 'Nariño', 'Sierra Nevada', 'Tolima'],
  'Costa Rica': ['Brunca', 'Central Valley', 'Guanacaste', 'Orosi', 'Tarrazú', 'West Valley'],
  Cuba: ['Escambray', 'Guantánamo', 'Sierra Maestra'],
  'Dominican Republic': ['Barahona', 'Cibao', 'Jarabacoa'],
  Ecuador: ['Imbabura', 'Loja', 'Pichincha', 'Zamora-Chinchipe'],
  'El Salvador': ['Apaneca-Ilamatepec', 'Alotepec-Metapán', 'El Bálsamo-Quezaltepec', 'Tecapa-Chinameca'],
  Ethiopia: ['Gedeo', 'Guji', 'Harrar', 'Jimma', 'Limu', 'Sidama', 'Yirgacheffe'],
  Guatemala: ['Acatenango', 'Antigua', 'Atitlán', 'Cobán', 'Fraijanes', 'Huehuetenango', 'San Marcos'],
  Haiti: ['Nord', 'Ouest', 'Sud-Est'],
  Honduras: ['Agalta', 'Comayagua', 'Copán', 'El Paraíso', 'Marcala', 'Montecillos', 'Opalaca'],
  India: ['Araku Valley', 'Chikmagalur', 'Coorg', 'Hassan', 'Wayanad'],
  Indonesia: ['Aceh Gayo', 'Bali Kintamani', 'Flores', 'Java', 'Lintong', 'Sulawesi Toraja'],
  Jamaica: ['Blue Mountain'],
  Kenya: ['Embu', 'Kirinyaga', 'Kiambu', 'Meru', 'Murang’a', 'Nyeri'],
  Laos: ['Bolaven Plateau', 'Champasak', 'Sekong'],
  Madagascar: ['Alaotra-Mangoro', 'Itasy'],
  Malawi: ['Misuku Hills', 'Mulanje', 'Thyolo'],
  Mexico: ['Chiapas', 'Oaxaca', 'Puebla', 'Veracruz'],
  Nicaragua: ['Estelí', 'Jinotega', 'Madriz', 'Matagalpa', 'Nueva Segovia'],
  Panama: ['Boquete', 'Renacimiento', 'Tierras Altas', 'Volcán'],
  'Papua New Guinea': ['Eastern Highlands', 'Jiwaka', 'Simbu', 'Western Highlands'],
  Peru: ['Amazonas', 'Cajamarca', 'Cusco', 'Junín', 'Puno', 'San Martín'],
  Philippines: ['Benguet', 'Kalinga', 'Sagada', 'Sultan Kudarat'],
  'Puerto Rico': ['Adjuntas', 'Lares', 'Yauco'],
  Rwanda: ['Gakenke', 'Huye', 'Nyamagabe', 'Nyamasheke', 'Rulindo'],
  Tanzania: ['Arusha', 'Kagera', 'Kilimanjaro', 'Mbeya', 'Ruvuma'],
  Thailand: ['Chiang Mai', 'Chiang Rai', 'Nan'],
  'Timor-Leste': ['Aileu', 'Ainaro', 'Ermera'],
  Uganda: ['Bugisu', 'Mount Elgon', 'Rwenzori', 'West Nile'],
  'United States': ['Hawaiʻi', 'Kauaʻi', 'Kona', 'Maui'],
  Vietnam: ['Đắk Lắk', 'Gia Lai', 'Kon Tum', 'Lâm Đồng'],
  Yemen: ['Bani Mattar', 'Haraz', 'Haimah', 'Raymah', 'Sa’dah'],
  Zambia: ['Isoka', 'Kasama', 'Nakonde'],
  Zimbabwe: ['Chipinge', 'Eastern Highlands'],
}

type ElevationRange = { min: number; max: number }
type OriginElevationEstimate = {
  country: ElevationRange
  regions?: Record<string, ElevationRange>
}

const coffeeOriginElevationEstimates: Record<string, OriginElevationEstimate> = {
  Brazil: {
    country: { min: 800, max: 1400 },
    regions: {
      'Cerrado Mineiro': { min: 800, max: 1300 },
      'Chapada Diamantina': { min: 900, max: 1400 },
      'Matas de Minas': { min: 700, max: 1300 },
      Mogiana: { min: 800, max: 1300 },
      'Sul de Minas': { min: 800, max: 1400 },
    },
  },
  'Costa Rica': {
    country: { min: 1000, max: 1800 },
    regions: {
      Brunca: { min: 800, max: 1500 },
      'Central Valley': { min: 1000, max: 1600 },
      Orosi: { min: 1000, max: 1700 },
      Tarrazú: { min: 1200, max: 1900 },
      'West Valley': { min: 1000, max: 1700 },
    },
  },
  Colombia: {
    country: { min: 1200, max: 2200 },
    regions: {
      Antioquia: { min: 1300, max: 2000 },
      Cauca: { min: 1500, max: 2100 },
      Huila: { min: 1300, max: 2000 },
      'Nariño': { min: 1600, max: 2300 },
      'Sierra Nevada': { min: 900, max: 1700 },
      Tolima: { min: 1200, max: 2200 },
    },
  },
  Ethiopia: {
    country: { min: 1400, max: 2300 },
    regions: {
      Gedeo: { min: 1700, max: 2300 },
      Guji: { min: 1700, max: 2300 },
      Harrar: { min: 1500, max: 2100 },
      Jimma: { min: 1400, max: 2000 },
      Limu: { min: 1400, max: 2100 },
      Sidama: { min: 1500, max: 2200 },
      Yirgacheffe: { min: 1700, max: 2200 },
    },
  },
  Guatemala: {
    country: { min: 1200, max: 2000 },
    regions: {
      Acatenango: { min: 1300, max: 1800 },
      Antigua: { min: 1500, max: 1700 },
      Atitlán: { min: 1300, max: 1700 },
      Cobán: { min: 1000, max: 1500 },
      Fraijanes: { min: 1200, max: 1800 },
      Huehuetenango: { min: 1500, max: 2000 },
      'San Marcos': { min: 1200, max: 1800 },
    },
  },
  Honduras: {
    country: { min: 1000, max: 1800 },
    regions: {
      Agalta: { min: 1000, max: 1500 },
      Comayagua: { min: 1000, max: 1700 },
      Copán: { min: 1000, max: 1600 },
      'El Paraíso': { min: 1000, max: 1700 },
      Marcala: { min: 1200, max: 1700 },
      Montecillos: { min: 1200, max: 1700 },
      Opalaca: { min: 1000, max: 1700 },
    },
  },
  Indonesia: {
    country: { min: 1000, max: 1800 },
    regions: {
      'Aceh Gayo': { min: 1200, max: 1700 },
      'Bali Kintamani': { min: 1200, max: 1600 },
      Flores: { min: 1000, max: 1600 },
      Java: { min: 900, max: 1700 },
      Lintong: { min: 1200, max: 1600 },
      'Sulawesi Toraja': { min: 1200, max: 1800 },
    },
  },
  Kenya: {
    country: { min: 1400, max: 2100 },
    regions: {
      Embu: { min: 1300, max: 1900 },
      Kirinyaga: { min: 1300, max: 1900 },
      Kiambu: { min: 1500, max: 2100 },
      Meru: { min: 1300, max: 2000 },
      Nyeri: { min: 1500, max: 2200 },
    },
  },
  Rwanda: {
    country: { min: 1400, max: 2100 },
    regions: {
      Gakenke: { min: 1600, max: 2100 },
      Huye: { min: 1500, max: 1900 },
      Nyamagabe: { min: 1500, max: 2000 },
      Nyamasheke: { min: 1400, max: 1900 },
      Rulindo: { min: 1500, max: 2100 },
    },
  },
}

export function estimateCoffeeOriginElevation(country: string, region: string): ElevationRange | undefined {
  const countryEstimate = Object.entries(coffeeOriginElevationEstimates).find(
    ([name]) => name.toLocaleLowerCase() === country.trim().toLocaleLowerCase(),
  )?.[1]
  if (!countryEstimate) return undefined

  const regionEstimate = Object.entries(countryEstimate.regions ?? {}).find(
    ([name]) => name.toLocaleLowerCase() === region.trim().toLocaleLowerCase(),
  )?.[1]
  return regionEstimate ?? countryEstimate.country
}
