// CEREBRO LOCAL DE NANA (paso 3a del TDD, decisión cerrada #11).
//
// Aquí NO hay inteligencia artificial: son reglas y tablas que corren en el
// celular, sin internet y sin clave. Hace cuatro cosas:
//   1. parseItems      — entiende «compré 6 jitomates y un kilo de arroz».
//   2. suggestRecipes  — cruza la despensa con la tabla de recetas.
//   3. findByCraving   — busca la receta de un antojo («se me antojan tacos»).
//   4. answerCooking   — responde accidentes de cocina con la tabla de
//                        diagnósticos destilada de Salt Fat Acid Heat.
// Con clave de Gemini (paso 3b, src/llm/) algunas de estas tareas las hace
// el modelo; estas funciones quedan como respaldo sin conexión, y siguen
// siendo las que cruzan CUALQUIER receta contra la despensa — también las
// que inventa Gemini (ver «Recetas de Gemini» más abajo).
import { RECIPES } from './data/recipes.js';
import { PANTRY_SYNONYMS, INGREDIENT_LABELS } from './data/pantry_names.js';
import { guessCategory } from './data/categories.js';
import { LLM_RECIPE_CACHE } from './data/config.js';
import { normalize, containsPhrase, sameWord, capitalize } from './text.js';

/* ---------- 1. Vocabulario: nombre del usuario → clave de receta ---------- */

// Todas las formas conocidas de decir un ingrediente. Parte de los sinónimos
// escritos a mano y se completa sola con las claves que usan las recetas.
const VOCAB = { ...PANTRY_SYNONYMS };
for (const r of RECIPES) {
  for (const key of [...r.required, ...r.optional, ...r.side]) {
    if (!VOCAB[key]) VOCAB[key] = key;
  }
}
// Frases largas primero: «caldo de pollo» debe ganarle a «pollo».
const VOCAB_KEYS = Object.keys(VOCAB).sort((a, b) => b.length - a.length);

// Convierte cualquier nombre a su clave de receta.
// «Jitomates saladet» → «jitomate»; «Pechuga de pollo» → «pollo».
// Si no lo conoce, regresa el nombre normalizado tal cual.
export function canonical(name) {
  const n = normalize(name);
  if (VOCAB[n]) return finalKey(VOCAB[n]);
  for (const key of VOCAB_KEYS) {
    if (containsPhrase(n, key)) return finalKey(VOCAB[key]);
  }
  return n;
}

// Un sinónimo puede apuntar a otro («chile jalapeno» → «chile»): se sigue
// la cadena una vez más para llegar a la clave final.
function finalKey(key) {
  return VOCAB[key] && VOCAB[key] !== key ? VOCAB[key] : key;
}

// Clave → texto para mostrar («jamon» → «jamón»).
export function label(key) {
  return INGREDIENT_LABELS[key] || key;
}
const defaultLabel = label;

/* ---------- 2. Entender una compra escrita o dictada ---------- */

const NUMBER_WORDS = { un: '1', una: '1', uno: '1', dos: '2', tres: '3', cuatro: '4', cinco: '5', seis: '6', siete: '7', ocho: '8', nueve: '9', diez: '10', doce: '12' };
const UNIT_SHORT = { kilo: 'kg', kilos: 'kg', kg: 'kg', litro: 'L', litros: 'L', l: 'L', gramos: 'g', gramo: 'g', g: 'g', ml: 'ml' };
// cantidad (número o palabra) + unidad opcional + «de» opcional, al inicio
const QTY_PATTERN = /^(\d+(?:[.,]\d+)?|medio|media|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce)\b\s*(kg|kilos?|gramos?|g|litros?|l|ml|piezas?|pzas?|latas?|bolsas?|paquetes?|botellas?|cajas?|manojos?|docenas?|barras?|rebanadas?)?\b\s*(?:de\s+)?/i;

// «compré pollo, 6 jitomates y un kilo de arroz» →
// [{name:'Pollo', qty:'hay'}, {name:'Jitomates', qty:'6'}, {name:'Arroz', qty:'1 kg'}]
// Si no se dice cantidad queda «hay»: Nana no inventa números.
export function parseItems(text) {
  const clean = String(text)
    .replace(/^\s*(compr[eé]|traje|tengo|hay|me falta[n]?|falta[n]?|apunta|anota)\s+/i, '');
  const parts = clean.split(/,|;|\n|\s+y\s+|\s+e\s+/i).map(s => s.trim()).filter(Boolean);

  const items = [];
  for (const part of parts) {
    let qty = 'hay';
    let name = part;
    const m = part.match(QTY_PATTERN);
    if (m && part.slice(m[0].length).trim()) {
      const num = NUMBER_WORDS[m[1].toLowerCase()] || m[1].toLowerCase();
      const unit = m[2] ? (UNIT_SHORT[m[2].toLowerCase()] || m[2].toLowerCase()) : '';
      qty = unit ? `${num} ${unit}` : num;
      name = part.slice(m[0].length).trim();
    }
    // «unas tortillas» → «tortillas»: el artículo no es parte del nombre
    name = name.replace(/^(unos|unas|el|la|los|las)\s+/i, '');
    name = capitalize(name.replace(/[.!?]+$/, ''));
    if (!name) continue;
    items.push({ name, qty, category: guessCategory(name) });
  }
  return items;
}

/* ---------- 3. ¿Qué cocino hoy? ---------- */

// Arma la tarjeta de una receta contra la despensa: qué usas y qué te falta.
function evaluate(recipe, have) {
  const required = [...new Set(recipe.required.map(canonical))];
  const optional = [...new Set(recipe.optional.map(canonical))].filter(k => !required.includes(k));
  // Las recetas de Gemini traen sus propios nombres para mostrar
  const label = key => recipe.labels?.[key] || defaultLabel(key);
  const missing = required.filter(k => !have.has(k));
  const usesRequired = required.filter(k => have.has(k));
  const usesOptional = optional.filter(k => have.has(k));
  return {
    id: recipe.id,
    title: recipe.name,
    minutes: recipe.minutes,
    // acompañamiento sugerido (sin repetir lo que la receta ya lleva)
    side: recipe.side.map(canonical).filter(k => !required.includes(k)).map(label),
    keys: [...required, ...optional],          // todo lo que la receta puede llevar
    uses: [...usesRequired, ...usesOptional].map(label),
    missing: missing.map(label),
    steps: recipe.steps.map((s, i) => `${i + 1}. ${s}`),
    fromGemini: !!recipe.fromGemini,
    hasMain: usesRequired.length > 0,          // ya tienes al menos un obligatorio
    score: usesOptional.length
  };
}

// Claves de lo que hay en la despensa (lo de «Hogar» no cuenta: no se come).
function pantryKeys(pantry) {
  return new Set(pantry.filter(it => it.category !== 'household').map(it => canonical(it.name)));
}

// Sugerencias ordenadas: primero las que salen completas, luego a las que
// les falta poco (2 cosas como máximo). Una receta incompleta solo entra si
// ya tienes alguno de sus ingredientes principales: proponer «pechuga asada»
// porque hay cebolla, sin tener pollo, sería ruido.
export function suggestRecipes(pantry) {
  const have = pantryKeys(pantry);
  return RECIPES
    .map(r => evaluate(r, have))
    .filter(r => r.missing.length === 0 || (r.hasMain && r.missing.length <= 2))
    .sort((a, b) =>
      a.missing.length - b.missing.length || b.score - a.score || a.minutes - b.minutes);
}

// Una receta concreta contra la despensa (para antojos y para la sesión).
export function recipeById(id, pantry) {
  const recipe = RECIPES.find(r => r.id === id) || extraRecipes.find(r => r.id === id);
  return recipe ? evaluate(recipe, pantryKeys(pantry)) : null;
}

/* ---------- Recetas de Gemini ---------- */

// Las recetas que inventa Gemini se guardan en el dispositivo (las últimas
// LLM_RECIPE_CACHE) para no volver a pedirlas y para que sigan ahí al
// recargar. Es el «RecipeSuggestion» del SPEC, en su versión más simple.
const EXTRA_KEY = 'nana.llm_recipes';
let extraRecipes = [];
try {
  const saved = JSON.parse(localStorage.getItem(EXTRA_KEY));
  if (Array.isArray(saved)) extraRecipes = saved.filter(r => r && r.id && Array.isArray(r.required) && Array.isArray(r.steps));
} catch { /* sin recetas guardadas */ }

// Recibe una receta ya validada por provider.js ({title, minutes, required,
// optional, steps}) y la deja lista para cruzarse con la despensa.
// Regresa su id. Si ya existía una con el mismo título, se reemplaza.
export function registerRecipe(raw) {
  const id = `llm_${normalize(raw.title).replace(/ /g, '_')}`;
  // labels: cómo mostrar cada ingrediente tal como lo escribió el modelo
  // («champiñones»), porque la clave interna va sin acentos.
  const labels = {};
  for (const name of [...raw.required, ...raw.optional]) labels[canonical(name)] = INGREDIENT_LABELS[canonical(name)] || name;
  const recipe = {
    id, name: raw.title, minutes: raw.minutes, side: [],
    required: raw.required, optional: raw.optional, steps: raw.steps,
    labels, fromGemini: true
  };
  extraRecipes = [recipe, ...extraRecipes.filter(r => r.id !== id)].slice(0, LLM_RECIPE_CACHE);
  try { localStorage.setItem(EXTRA_KEY, JSON.stringify(extraRecipes)); } catch { /* sin espacio: viven en memoria */ }
  return id;
}

// Títulos de todo lo que Nana ya se sabe (para pedirle a Gemini cosas nuevas).
export function knownTitles() {
  return [...RECIPES, ...extraRecipes].map(r => r.name);
}

/* ---------- 4. Antojos ---------- */

const STOPWORDS = new Set(['se', 'me', 'antoja', 'antojan', 'antojo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'con', 'quiero', 'algo', 'el', 'la', 'los', 'las', 'y', 'o', 'para', 'hoy', 'comer', 'cenar', 'desayunar', 'hacer', 'cocinar', 'ganas', 'tengo', 'que', 'a', 'al', 'en', 'rico', 'rica', 'nana']);

// «se me antoja un sándwich de queso» → id de la receta que mejor le queda,
// o null si Nana no se sabe ninguna parecida.
// Puntos: 3 por palabra que coincide con el nombre de la receta, 2 si es un
// ingrediente obligatorio, 1 si es opcional. Se necesita al menos 2.
// Si dos recetas empatan («tacos»), gana a la que le falta menos hoy.
//
// Regresa { id, complete }: `complete` es true cuando TODAS las palabras del
// antojo cuadraron con la receta. «tacos al pastor» encuentra «tacos de
// bistec» pero incompleto («pastor» no cuadró): con Gemini conectado, eso
// es señal de que conviene preguntarle a él.
export function findByCraving(text, pantry = []) {
  const words = normalize(text).split(' ').filter(w => w && !STOPWORDS.has(w));
  if (!words.length) return { id: null, complete: false };
  const have = pantryKeys(pantry);
  const all = [...RECIPES, ...extraRecipes];

  let best = null;
  let bestScore = 0;
  let bestLacks = Infinity;
  let bestComplete = false;
  for (const r of all) {
    const nameWords = normalize(r.name).split(' ');
    const required = r.required.map(canonical);
    const optional = r.optional.map(canonical);
    let score = 0;
    let matched = 0;
    for (const w of words) {
      const key = canonical(w);
      if (nameWords.some(nw => sameWord(nw, w))) { score += 3; matched++; }
      else if (required.includes(key)) { score += 2; matched++; }
      else if (optional.includes(key)) { score += 1; matched++; }
    }
    const lacks = required.filter(k => !have.has(k)).length;
    if (score > bestScore || (score === bestScore && score > 0 && lacks < bestLacks)) {
      bestScore = score; best = r.id; bestLacks = lacks; bestComplete = matched === words.length;
    }
  }
  return bestScore >= 2 ? { id: best, complete: bestComplete } : { id: null, complete: false };
}

/* ---------- 5. Accidentes de cocina (chat sin LLM) ---------- */

// Atajos que se muestran como botones en la pantalla de cocinando.
// `symptom` es el texto EXACTO de FLAVOR_DIAGNOSIS en cooking_rules.js.
export const QUICK_PROBLEMS = [
  { label: 'Quedó salado', symptom: 'quedo demasiado salado' },
  { label: 'Sabe soso', symptom: 'sabe plano o aburrido' },
  { label: 'Quedó seco', symptom: 'la carne quedo seca y dura' },
  { label: 'Se está quemando', symptom: 'se quemo por fuera y quedo crudo por dentro' },
  { label: 'Quedó aguado', symptom: 'la salsa esta aguada y sin fuerza' },
  { label: 'Muy grasoso', symptom: 'se siente pesado, grasoso o empalagoso' }
];

// Palabras que delatan cada problema. Se revisan en orden: lo específico
// («frijoles duros») antes que lo general («duro»).
const PROBLEM_KEYWORDS = [
  { words: ['frijol'], also: ['duro'], symptom: 'los frijoles siguen duros' },
  { words: ['mayonesa', 'aderezo'], also: ['corto', 'corta'], symptom: 'la mayonesa o el aderezo se corto' },
  { words: ['corto', 'cortada', 'grumos', 'granulosa'], symptom: 'la salsa con lacteo se corto o quedo granulosa' },
  { words: ['salado', 'salada', 'mucha sal', 'pase de sal', 'paso de sal', 'pasado de sal'], symptom: 'quedo demasiado salado' },
  { words: ['soso', 'sosa', 'insipido', 'desabrido', 'sin sabor', 'plano', 'falta sabor', 'no sabe'], symptom: 'sabe plano o aburrido' },
  { words: ['quemo', 'quemando', 'quemado', 'quemada', 'crudo por dentro', 'pego', 'pegando'], symptom: 'se quemo por fuera y quedo crudo por dentro' },
  { words: ['chicloso', 'chiclosa', 'correoso', 'correosa'], symptom: 'el guiso de carne dura sigue chicloso' },
  { words: ['seco', 'seca', 'duro', 'dura', 'reseco', 'reseca'], symptom: 'la carne quedo seca y dura' },
  { words: ['aguada', 'aguado', 'caldoso', 'caldosa', 'liquida', 'liquido'], symptom: 'la salsa esta aguada y sin fuerza' },
  { words: ['grasoso', 'grasosa', 'pesado', 'empalagoso', 'mucho aceite', 'mucha grasa'], symptom: 'se siente pesado, grasoso o empalagoso' },
  { words: ['acido', 'acida', 'agrio', 'agria', 'mucho limon'], symptom: 'quedo demasiado acido o agrio' },
  { words: ['dulce'], symptom: 'quedo demasiado dulce' },
  { words: ['amargo', 'amarga'], symptom: 'sabe amargo' },
  { words: ['palido', 'no dora', 'no doro', 'no se dora'], symptom: 'no doro, quedo palido y aguado' },
  { words: ['cebolla cruda'], symptom: 'la cebolla se quedo cruda flotando en la salsa' }
];

// Los diagnósticos pesan ~35 KB: se cargan solo la primera vez que se usan
// (regla del TDD: el conocimiento culinario nunca va en el arranque).
let diagnosisCache = null;
async function loadDiagnosis() {
  if (!diagnosisCache) {
    const mod = await import('./data/cooking_rules.js');
    diagnosisCache = mod.FLAVOR_DIAGNOSIS;
  }
  return diagnosisCache;
}

// La tabla viene sin acentos (así se destiló del libro); aquí se le devuelven
// a las palabras más comunes para que Nana no se lea descuidada.
const ACCENTS = [
  [/\bacido\b/g, 'ácido'], [/\bAcido\b/g, 'Ácido'], [/\bacida\b/g, 'ácida'],
  [/\blimon\b/g, 'limón'], [/\bLimon\b/g, 'Limón'], [/\bazucar\b/g, 'azúcar'], [/\badicion\b/g, 'adición'],
  [/\bliquido\b/g, 'líquido'], [/\bcoccion\b/g, 'cocción'], [/\bmas\b/g, 'más'],
  [/\bsarten\b/g, 'sartén'], [/\balmidon\b/g, 'almidón'], [/\balmidonado\b/g, 'almidonado'],
  [/\bahi\b/g, 'ahí'], [/\bsegun\b/g, 'según'], [/\btambien\b/g, 'también'],
  [/\bdespues\b/g, 'después'], [/\brapido\b/g, 'rápido'], [/\bmaximo\b/g, 'máximo'],
  [/\bminimo\b/g, 'mínimo'], [/\balgun\b/g, 'algún'], [/\bningun\b/g, 'ningún'],
  [/\besten\b/g, 'estén'], [/\basi\b/g, 'así'], [/\bfrio\b/g, 'frío'], [/\bfria\b/g, 'fría'],
  [/\bjamon\b/g, 'jamón']
];
function withAccents(text) {
  return ACCENTS.reduce((t, [from, to]) => t.replace(from, to), text);
}

// Respuesta de Nana a lo que el usuario cuenta mientras cocina.
// Regresa siempre un texto: el arreglo si reconoce el problema, o una
// respuesta honesta de lo que sí sabe hacer sin cerebro conectado.
export async function answerCooking(text, exactSymptom = null) {
  const diagnosis = await loadDiagnosis();
  const n = normalize(text);

  let symptom = exactSymptom;
  if (!symptom) {
    const hit = PROBLEM_KEYWORDS.find(p =>
      p.words.some(w => n.includes(w)) && (!p.also || p.also.some(w => n.includes(w))));
    symptom = hit ? hit.symptom : null;
  }
  const found = symptom && diagnosis.find(d => d.symptom === symptom);
  if (found) return withAccents(found.fix);

  return 'Eso todavía no lo sé contestar con mi cerebro integrado. Lo que sí sé es arreglar accidentes: dime cómo quedó (salado, soso, seco, aguado, quemado…) o toca uno de los botones de arriba.';
}
