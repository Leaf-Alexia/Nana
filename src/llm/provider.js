// CAPA ADAPTADORA DEL LLM (paso 3b, decisión cerrada #11).
//
// Es la única puerta entre la app y el cerebro conectado. Las pantallas y
// state.js llaman a estas funciones y no saben que detrás está Gemini;
// cambiar de proveedor sería cambiar el `import` de abajo.
//
// Dos reglas de seguridad (TDD):
//   1. Toda respuesta se VALIDA antes de usarse. Si no tiene la forma pedida
//      se reintenta una vez; si vuelve a fallar se avisa (error `bad`).
//   2. Lo que regresa el modelo se limpia y se recorta: solo texto corto,
//      con topes de cantidad. Nunca se inserta como HTML.
import { generate, LlmError } from './gemini.js';
import {
  PERSONA, PING_PROMPT, PHOTO_PROMPT, groceriesPrompt, cravingPrompt, ideasPrompt, chatSystemPrompt
} from './prompts.js';
import { LLM_CONFIG } from '../data/config.js';

export { LlmError };

/* ---------- La clave: vive solo en este dispositivo ---------- */

const KEY_STORAGE = 'nana.gemini_key';

export function getKey() {
  try { return localStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; }
}

export function saveKey(key) {
  try { localStorage.setItem(KEY_STORAGE, key.trim()); } catch { /* sin almacenamiento */ }
}

export function clearKey() {
  try { localStorage.removeItem(KEY_STORAGE); } catch { /* nada que borrar */ }
}

// ¿Hay cerebro conectado?
export function hasBrain() { return !!getKey(); }

// Los últimos 4 caracteres, para mostrar «••••abcd» sin enseñar la clave.
export function keyHint() {
  const key = getKey();
  return key ? `••••${key.slice(-4)}` : '';
}

// Mensaje amable para cada tipo de error.
export function errorMessage(err) {
  const kind = err instanceof LlmError ? err.kind : 'bad';
  switch (kind) {
    case 'key': return 'Google no aceptó la clave. Revisa que esté completa o crea una nueva.';
    case 'quota': return 'Se acabó el límite gratuito de Gemini por ahora. Suele liberarse en un minuto o al día siguiente.';
    case 'model': return 'El modelo de Gemini configurado ya no existe. Hay que actualizarlo en la app.';
    case 'busy': return 'Gemini está saturado en este momento.';
    case 'network': return 'No pude llegar a Gemini: revisa tu internet.';
    case 'blocked': return 'Gemini no quiso contestar eso.';
    case 'empty': return 'Gemini contestó vacío.';
    default: return 'Gemini contestó algo que no entendí.';
  }
}

/* ---------- Limpieza y validación ---------- */

// Texto corto y limpio: sin saltos de línea ni espacios dobles.
function cleanText(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

// Saca el JSON de la respuesta aunque venga envuelto en ```json … ```
// o con una frase alrededor.
function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new LlmError('bad', 'sin JSON');
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new LlmError('bad', 'JSON inválido');
  }
}

// {"items":[{name, qty}]} → lista limpia. Lanza `bad` si no tiene esa forma.
function validateItems(data) {
  if (!data || !Array.isArray(data.items)) throw new LlmError('bad', 'falta items');
  return data.items
    .map(it => ({ name: cleanText(it?.name, 60), qty: cleanText(it?.qty, 30) || 'hay' }))
    .filter(it => it.name)
    .slice(0, LLM_CONFIG.maxItems);
}

// Una receta del modelo → receta limpia, o null si vino vacía (título "").
function validateRecipe(data) {
  if (!data || typeof data !== 'object') throw new LlmError('bad', 'receta sin forma');
  const title = cleanText(data.title, 60);
  if (!title) return null;
  const list = (value, max) => (Array.isArray(value) ? value : [])
    .map(v => cleanText(v, 40).toLowerCase()).filter(Boolean).slice(0, max);
  const required = list(data.required, 10);
  const steps = (Array.isArray(data.steps) ? data.steps : [])
    .map(s => cleanText(s, 220).replace(/^\d+[.)]\s*/, '')).filter(Boolean).slice(0, LLM_CONFIG.maxSteps);
  if (!required.length || !steps.length) throw new LlmError('bad', 'receta incompleta');
  const minutes = Math.round(Number(data.minutes));
  return {
    title,
    minutes: minutes > 0 && minutes < 600 ? minutes : 30,
    required,
    optional: list(data.optional, 10).filter(o => !required.includes(o)),
    steps
  };
}

// Pide JSON y lo valida; si la primera respuesta no sirve, reintenta UNA vez.
// Los errores de red, clave o cuota no se reintentan: repetir no los arregla.
async function askJson(turns, validate) {
  const key = getKey();
  if (!key) throw new LlmError('key', 'sin clave');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await generate({ key, system: PERSONA, turns });
      return validate(extractJson(text));
    } catch (err) {
      const retry = err instanceof LlmError && (err.kind === 'bad' || err.kind === 'empty');
      if (!retry || attempt === 1) throw err;
    }
  }
  throw new LlmError('bad', 'sin respuesta');
}

/* ---------- Lo que Nana sabe hacer con cerebro conectado ---------- */

// Prueba de conexión: una petición mínima de verdad (no basta con listar
// modelos: eso solo confirma que la clave existe, no que pueda generar).
export async function testConnection() {
  const key = getKey();
  if (!key) throw new LlmError('key', 'sin clave');
  await generate({ key, system: '', turns: [{ role: 'user', text: PING_PROMPT }] });
  return true;
}

// «compré como medio kilo de pechuga y unas cebollitas» → [{name, qty}]
export function parseGroceries(text) {
  return askJson([{ role: 'user', text: groceriesPrompt(cleanText(text, 1500)) }], validateItems);
}

// Foto de una lista o ticket → [{name, qty}]
//   image = { mimeType, data } (base64, ya achicada)
export function readListPhoto(image) {
  return askJson([{ role: 'user', text: PHOTO_PROMPT, image }], validateItems);
}

// Antojo → una receta (o null si no es algo que se cocine).
export function inferRecipe(craving, pantryNames) {
  return askJson(
    [{ role: 'user', text: cravingPrompt(cleanText(craving, 200), pantryNames) }],
    validateRecipe
  );
}

// Ideas nuevas con lo que hay → hasta `maxRecipes` recetas.
export function suggestRecipes(pantryNames, knownTitles) {
  return askJson(
    [{ role: 'user', text: ideasPrompt(pantryNames, knownTitles, LLM_CONFIG.maxRecipes) }],
    data => {
      if (!data || !Array.isArray(data.recipes)) throw new LlmError('bad', 'falta recipes');
      const recipes = [];
      for (const raw of data.recipes.slice(0, LLM_CONFIG.maxRecipes)) {
        try {
          const recipe = validateRecipe(raw);
          if (recipe) recipes.push(recipe);
        } catch { /* una receta mala no tira las demás */ }
      }
      if (!recipes.length) throw new LlmError('bad', 'ninguna receta válida');
      return recipes;
    }
  );
}

// Chat de la sesión de cocina → texto de Nana.
//   session: la receta en curso (título, pasos, cuáles van hechos, chat)
export async function cookingChat(session, pantryNames, message) {
  const key = getKey();
  if (!key) throw new LlmError('key', 'sin clave');
  // Contexto: los últimos mensajes (sin el saludo inicial de Nana, porque
  // la conversación con el modelo debe empezar con el usuario).
  const history = session.chat
    .filter(m => !m.pending)
    .slice(-LLM_CONFIG.chatHistory)
    .map(m => ({ role: m.who === 'nana' ? 'model' : 'user', text: m.text }));
  while (history.length && history[0].role !== 'user') history.shift();

  const text = await generate({
    key,
    system: chatSystemPrompt(session, pantryNames),
    turns: [...history, { role: 'user', text: cleanText(message, 500) }]
  });
  return text.replace(/\s+/g, ' ').trim().slice(0, LLM_CONFIG.maxChatChars);
}
