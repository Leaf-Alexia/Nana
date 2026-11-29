// Categorías de despensa: qué es cada ingrediente y con qué color se señala.
// Regla de ARTE.md: el color de categoría va en bordes/cintas, nunca como
// chip sin texto — así no se confunde con los post-its de origen de la lista.
// El color vive como token CSS (tokens.css); aquí solo se referencia.

import { normalize, containsPhrase } from '../text.js';

export const CATEGORIES = [
  { key: 'proteins',   label: 'Proteínas',               cssVar: '--cat-proteins' },
  { key: 'vegetables', label: 'Verduras',                cssVar: '--cat-vegetables' },
  { key: 'fruits',     label: 'Frutas',                  cssVar: '--cat-fruits' },
  { key: 'dairy',      label: 'Lácteos',                 cssVar: '--cat-dairy' },
  { key: 'staples',    label: 'Básicos',                 cssVar: '--cat-staples' },
  { key: 'spices',     label: 'Condimentos y especias',  cssVar: '--cat-spices' },
  { key: 'household',  label: 'Hogar',                   cssVar: '--cat-household' }
];

// Mapa palabra→categoría del cerebro local (sin LLM). Las claves van en
// minúsculas y SIN acentos, porque el nombre se normaliza antes de buscar.
const NAME_TO_CATEGORY = {
  // Proteínas
  'pollo': 'proteins', 'pechuga': 'proteins', 'huevo': 'proteins', 'blanquillo': 'proteins',
  'carne': 'proteins', 'carne molida': 'proteins', 'bistec': 'proteins', 'milanesa': 'proteins',
  'chuleta': 'proteins', 'cerdo': 'proteins', 'res': 'proteins', 'pescado': 'proteins',
  'atun': 'proteins', 'sardina': 'proteins', 'salchicha': 'proteins', 'jamon': 'proteins',
  'chorizo': 'proteins', 'tocino': 'proteins', 'camaron': 'proteins',
  // Verduras
  'jitomate': 'vegetables', 'tomate': 'vegetables', 'cebolla': 'vegetables', 'cebollita': 'vegetables', 'ajo': 'vegetables',
  'cilantro': 'vegetables', 'chile': 'vegetables', 'jalapeno': 'vegetables', 'serrano': 'vegetables',
  'papa': 'vegetables', 'zanahoria': 'vegetables', 'calabaza': 'vegetables', 'calabacita': 'vegetables',
  'lechuga': 'vegetables', 'chicharo': 'vegetables', 'elote': 'vegetables', 'nopal': 'vegetables',
  'pepino': 'vegetables', 'brocoli': 'vegetables', 'espinaca': 'vegetables', 'epazote': 'vegetables',
  'champinon': 'vegetables', 'ejote': 'vegetables', 'apio': 'vegetables', 'pimiento': 'vegetables',
  // Frutas
  'platano': 'fruits', 'manzana': 'fruits', 'limon': 'fruits', 'naranja': 'fruits',
  'aguacate': 'fruits', 'mango': 'fruits', 'papaya': 'fruits', 'fresa': 'fruits', 'uva': 'fruits',
  'pina': 'fruits', 'sandia': 'fruits', 'melon': 'fruits', 'guayaba': 'fruits', 'pera': 'fruits',
  'mandarina': 'fruits', 'toronja': 'fruits',
  // Lácteos
  'leche': 'dairy', 'queso': 'dairy', 'crema': 'dairy', 'mantequilla': 'dairy', 'yogur': 'dairy',
  'yogurt': 'dairy', 'yoghurt': 'dairy',
  // Básicos
  'arroz': 'staples', 'aceite': 'staples', 'tortilla': 'staples', 'pan': 'staples', 'bolillo': 'staples',
  'telera': 'staples', 'frijol': 'staples', 'lenteja': 'staples', 'pasta': 'staples', 'fideo': 'staples',
  'espagueti': 'staples', 'azucar': 'staples', 'harina': 'staples', 'avena': 'staples', 'cereal': 'staples',
  'tostada': 'staples', 'galleta': 'staples', 'cafe': 'staples', 'catsup': 'staples',
  'mayonesa': 'staples', 'mostaza': 'staples', 'salsa': 'staples', 'pure de tomate': 'staples',
  'caldo de pollo': 'staples', 'consome': 'staples',
  // Condimentos y especias
  'sal': 'spices', 'comino': 'spices', 'pimienta': 'spices', 'oregano': 'spices', 'canela': 'spices',
  'chile en polvo': 'spices', 'tajin': 'spices', 'laurel': 'spices', 'vinagre': 'spices',
  'chipotle': 'spices', 'vainilla': 'spices',
  // Hogar (no se come: el motor de recetas lo ignora)
  'jabon': 'household', 'servilleta': 'household', 'papel': 'household', 'detergente': 'household',
  'cloro': 'household', 'shampoo': 'household', 'pasta de dientes': 'household', 'esponja': 'household',
  'bolsas de basura': 'household', 'suavizante': 'household', 'fibra': 'household'
};

// De la frase más larga a la más corta: así «caldo de pollo» gana a «pollo»
// y «chile en polvo» gana a «chile».
const WORDS_BY_LENGTH = Object.keys(NAME_TO_CATEGORY).sort((a, b) => b.length - a.length);

// Adivina la categoría por nombre; si no la conoce, cae en «básicos».
// Compara por PALABRAS COMPLETAS (ver text.js): «sal» ya no se confunde con
// «salchichas» ni con «ensalada», y los plurales se entienden solos.
export function guessCategory(name) {
  const n = normalize(name);
  for (const word of WORDS_BY_LENGTH) {
    if (containsPhrase(n, word)) return NAME_TO_CATEGORY[word];
  }
  return 'staples';
}

// Color CSS listo para usar en estilos: var(--cat-…)
export function categoryColor(key) {
  const cat = CATEGORIES.find(c => c.key === key);
  return `var(${cat ? cat.cssVar : '--cat-staples'})`;
}

export function categoryLabel(key) {
  const cat = CATEGORIES.find(c => c.key === key);
  return cat ? cat.label : 'Básicos';
}
