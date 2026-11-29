// Estado de la app.
// Patrón mínimo: un objeto de estado + suscriptores que redibujan.
// Regla de guardado (paso 2): primero se escribe en la base (db.js) y luego
// se actualiza la pantalla, así lo que ves siempre es lo que quedó guardado.
// Desde el paso 3a las recetas ya no son de demostración: salen del cerebro
// local (brain.js) cruzando tu despensa real con la tabla de recetas.
import { db, HOUSEHOLD, requestPersistence } from './db.js';
import { guessCategory } from './data/categories.js';
import { sameName, capitalize } from './text.js';
import {
  parseItems, suggestRecipes, recipeById, findByCraving, canonical, answerCooking
} from './brain.js';

// Cuántas sugerencias se ven de entrada y cuántas suma «otras ideas».
const IDEAS_STEP = 4;
// La sesión de cocina se guarda aparte (es temporal: ver SPEC, CookingSession).
const SESSION_KEY = 'nana.cooking_session';

const state = {
  screen: 'home',      // pantalla visible: home|capture|pantry|cook|cooking|list|settings
  toast: '',           // aviso verde de Nana (flota sobre la barra de abajo)
  pantry: [],          // se llena desde la base al arrancar (loadData)
  shop: [],
  editingId: null,     // renglón de la despensa que se está editando

  // Añadir a la despensa
  captureDraft: '',    // lo que llevas escrito (para no perderlo al redibujar)
  parsed: [],          // cosas ya entendidas, esperando «guardar»

  // Lista de compras
  listDraft: '',
  showAllBasics: false,

  // Cocinar hoy
  openRecipe: null,    // id de la receta con los pasos abiertos
  ideasShown: IDEAS_STEP,
  cravings: [],        // ids de recetas pedidas por antojo (van arriba, en rosa)
  cravingMiss: '',     // antojo que Nana no se sabe (para ofrecer apuntarlo)
  ideasNote: '',

  // Cocinando
  session: null,       // { recipeId, title, steps, keys, done: [], chat: [] }
  finishing: null,     // null o lista de ids de despensa marcados «se acabó»

  // Ajustes
  importPreview: null, // respaldo leído, esperando confirmación
  settingsNote: ''
};

const listeners = new Set();

export function getState() { return state; }

export function subscribe(fn) { listeners.add(fn); }

// Mezcla cambios y redibuja. Es el único camino para mutar el estado
// (salvo los borradores de texto, que se guardan sin redibujar: ver setDraft).
export function setState(patch) {
  Object.assign(state, patch);
  listeners.forEach(fn => fn(state));
}

// Guarda lo que se va escribiendo SIN redibujar (redibujar a media palabra
// cerraría el teclado del celular).
export function setDraft(key, value) { state[key] = value; }

export function go(screen) {
  setState({ screen, toast: '', ideasNote: '', editingId: null, finishing: null, importPreview: null, settingsNote: '' });
}

/* ---------- Base de datos ---------- */

async function readAll() {
  const [pantry, shop] = await Promise.all([
    db.pantry.where('household_id').equals(HOUSEHOLD).toArray(),
    db.shop.where('household_id').equals(HOUSEHOLD).toArray()
  ]);
  return { pantry, shop };
}

// Lee despensa y lista guardadas, y la sesión de cocina si quedó una abierta.
// Se llama una vez al abrir la app.
export async function loadData() {
  await requestPersistence();
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { /* sesión dañada: se ignora */ }
  setState({ ...(await readAll()), session });
}

// Agrega cosas a la despensa. Si ya existe algo con el mismo nombre no se
// duplica: se actualiza su cantidad (solo si la nueva dice algo concreto).
async function addToPantry(items) {
  const now = new Date().toISOString();
  const current = await db.pantry.where('household_id').equals(HOUSEHOLD).toArray();
  for (const it of items) {
    const existing = current.find(p => sameName(p.name, it.name));
    if (existing) {
      const qty = it.qty && it.qty !== 'hay' ? it.qty : existing.qty;
      await db.pantry.update(existing.id, { qty, added_at: now });
    } else {
      const row = { household_id: HOUSEHOLD, name: it.name, qty: it.qty || 'hay', category: it.category || guessCategory(it.name), added_at: now };
      row.id = await db.pantry.add(row);
      current.push(row);
    }
  }
}

// Agrega cosas a la lista de compras (sin duplicar). Regresa cuántas entraron.
async function addToShop(items, origin) {
  const current = await db.shop.where('household_id').equals(HOUSEHOLD).toArray();
  let added = 0;
  for (const it of items) {
    if (current.some(s => sameName(s.name, it.name))) continue;
    // qty es opcional («2 kg»): si se escribió, viaja con el renglón hasta la despensa
    const qty = it.qty && it.qty !== 'hay' ? it.qty : '';
    const row = { household_id: HOUSEHOLD, name: it.name, qty, origin, category: it.category || guessCategory(it.name), checked: false };
    row.id = await db.shop.add(row);
    current.push(row);
    added++;
  }
  return added;
}

/* ---------- Despensa ---------- */

export function startEdit(id) { setState({ editingId: id }); }

export async function updatePantryItem(id, changes) {
  const name = changes.name.trim();
  if (!name) return;
  await db.pantry.update(id, { name, qty: changes.qty.trim() || 'hay', category: guessCategory(name) });
  setState({ ...(await readAll()), editingId: null });
}

// «Ya no tengo esto» — corrección de un toque (decisión cerrada #10).
export async function deletePantryItem(id) {
  await db.pantry.delete(id);
  setState({ ...(await readAll()), editingId: null });
}

// «Se acabó — apúntalo»: sale de la despensa y entra a la lista de compras.
export async function ranOut(id) {
  const item = state.pantry.find(p => p.id === id);
  if (!item) return;
  await db.pantry.delete(id);
  await addToShop([{ name: item.name, category: item.category }], 'manual');
  setState({ ...(await readAll()), editingId: null, toast: `Apunté ${item.name.toLowerCase()} en tu lista de compras.` });
}

/* ---------- Añadir a la despensa ---------- */

// Suma cosas a la lista «por guardar» sin repetir nombres.
function mergeParsed(items) {
  const parsed = [...state.parsed];
  for (const it of items) {
    if (!parsed.some(p => sameName(p.name, it.name))) parsed.push(it);
  }
  return parsed;
}

// «Apúntalo, Nana»: entiende el texto escrito o dictado.
export function addCaptureText(text) {
  const items = parseItems(text);
  if (!items.length) return;
  setState({ parsed: mergeParsed(items), captureDraft: '' });
}

// Un toque en un básico («Arroz») lo suma a lo por guardar.
export function addCaptureBasic(basic) {
  setState({ parsed: mergeParsed([{ name: basic.name, qty: 'hay', category: basic.category }]) });
}

export function removeParsed(index) {
  setState({ parsed: state.parsed.filter((_, i) => i !== index) });
}

// Cambiar la cantidad de un renglón por guardar (sin redibujar).
export function setParsedQty(index, qty) {
  if (state.parsed[index]) state.parsed[index].qty = qty.trim() || 'hay';
}

export async function saveParsed() {
  // Si quedó texto sin «apuntar», también se guarda: nada se pierde.
  const items = mergeParsed(parseItems(state.captureDraft));
  if (!items.length) return;
  await addToPantry(items);
  setState({
    ...(await readAll()),
    parsed: [],
    captureDraft: '',
    screen: 'pantry',
    toast: items.length === 1 ? 'Guardé 1 cosa en tu despensa.' : `Guardé ${items.length} cosas en tu despensa.`
  });
}

/* ---------- Lista de compras ---------- */

// Escribir en la lista: acepta una cosa o varias separadas por comas.
export async function addShopText(text) {
  const items = parseItems(text);
  if (!items.length) return;
  const added = await addToShop(items, 'manual');
  setState({
    ...(await readAll()),
    listDraft: '',
    toast: added ? '' : 'Eso ya estaba en tu lista.'
  });
}

// Un toque en un básico lo apunta en la lista.
export async function addShopBasic(basic) {
  await addToShop([{ name: basic.name, category: basic.category }], 'manual');
  setState(await readAll());
}

export async function deleteShopItem(id) {
  await db.shop.delete(id);
  setState(await readAll());
}

export async function toggleShopItem(item) {
  await db.shop.update(item.id, { checked: !item.checked });
  setState(await readAll());
}

// «Ya compré»: lo palomeado pasa a la despensa y sale de la lista.
export async function buyDone() {
  const bought = state.shop.filter(i => i.checked);
  if (!bought.length) {
    setState({ toast: 'Palomea primero lo que ya compraste.' });
    return;
  }
  await addToPantry(bought.map(b => ({ name: b.name, qty: b.qty, category: b.category })));
  await db.shop.bulkDelete(bought.map(b => b.id));
  setState({
    ...(await readAll()),
    screen: 'pantry',
    toast: bought.length === 1 ? 'Pasé 1 cosa a tu despensa.' : `Pasé ${bought.length} cosas a tu despensa.`
  });
}

/* ---------- Cocinar hoy ---------- */

// Lo que ven las pantallas: antojos arriba y luego las sugerencias del día.
// `total` dice si todavía quedan ideas por mostrar.
export function getCookView(s = state) {
  const cravings = s.cravings
    .map(id => recipeById(id, s.pantry))
    .filter(Boolean)
    .map(r => ({ ...r, antojo: true }));
  const all = suggestRecipes(s.pantry).filter(r => !s.cravings.includes(r.id));
  return {
    recipes: [...cravings, ...all.slice(0, s.ideasShown)],
    hasMore: all.length > s.ideasShown,
    readyCount: all.filter(r => r.missing.length === 0).length + cravings.filter(r => r.missing.length === 0).length
  };
}

// ¿Ya está en la lista de compras? (compara por ingrediente, no por letra)
export function isInShop(name, s = state) {
  const key = canonical(name);
  return s.shop.some(i => canonical(i.name) === key);
}

// El antojo entra como sugerencia arriba (rosa) si Nana se sabe la receta.
export function submitCraving(text) {
  const t = text.trim();
  if (!t) return;
  const id = findByCraving(t, state.pantry);
  if (!id) {
    setState({ cravingMiss: t });
    return;
  }
  setState({
    cravings: [id, ...state.cravings.filter(c => c !== id)],
    openRecipe: null,
    cravingMiss: ''
  });
}

// Antojo que Nana no se sabe: se apunta tal cual en la lista (origen: antojo).
export async function sendCravingToList() {
  const name = capitalize(state.cravingMiss);
  await addToShop([{ name }], 'antojo');
  setState({ ...(await readAll()), cravingMiss: '', toast: `Apunté «${name}» en tu lista.` });
}

export function dismissCraving(id) {
  setState({ cravings: state.cravings.filter(c => c !== id) });
}

export function toggleRecipe(id) {
  setState({ openRecipe: state.openRecipe === id ? null : id });
}

// Manda a la lista lo que le falta a una receta.
export async function sendMissing(id) {
  const recipe = recipeById(id, state.pantry);
  if (!recipe || !recipe.missing.length) return;
  const origin = state.cravings.includes(id) ? 'antojo' : 'receta';
  await addToShop(recipe.missing.map(m => ({ name: capitalize(m) })), origin);
  setState({ ...(await readAll()), toast: `Apunté ${recipe.missing.join(' y ')} en tu lista.` });
}

// «Recomiéndame otras cosas»: muestra las siguientes recetas de la tabla.
export function askMoreIdeas() {
  const { hasMore } = getCookView();
  if (hasMore) {
    setState({ ideasShown: state.ideasShown + IDEAS_STEP, ideasNote: '' });
  } else {
    setState({ ideasNote: 'Con lo que hay en tu despensa, esas son todas mis ideas. Si compras algo más o me dices un antojo, te salen otras.' });
  }
}

/* ---------- Cocinando (sesión temporal) ---------- */

// Guarda la sesión también fuera de la base: así puedes cerrar la app a
// media receta y al volver sigue ahí («cocinando ahora»).
function withSession(session, extra = {}) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* sin espacio: la sesión vive solo en memoria */ }
  setState({ session, ...extra });
}

export function startCooking(id) {
  const recipe = recipeById(id, state.pantry);
  if (!recipe) return;
  withSession({
    recipeId: recipe.id,
    title: recipe.title,
    steps: recipe.steps,
    keys: recipe.keys,
    done: [],
    chat: [{ who: 'nana', text: `Vamos con ${recipe.title.toLowerCase()}. Palomea cada paso al terminarlo; si algo sale mal, dímelo y lo arreglamos.` }]
  }, { screen: 'cooking', finishing: null });
}

// Palomear o despalomear un paso de la receta.
export function toggleStep(index) {
  const done = state.session.done.includes(index)
    ? state.session.done.filter(i => i !== index)
    : [...state.session.done, index];
  withSession({ ...state.session, done });
}

// Mensaje del usuario → respuesta del cerebro local.
// `symptom` viene cuando se tocó un botón de problema (respuesta directa).
export async function sendChat(text, symptom = null) {
  const t = text.trim();
  if (!t || !state.session) return;
  const reply = await answerCooking(t, symptom);
  if (!state.session) return;
  withSession({
    ...state.session,
    chat: [...state.session.chat, { who: 'tu', text: t }, { who: 'nana', text: reply }]
  });
}

// Cosas de la despensa que esta receta usa (candidatas a «se acabó»).
export function sessionPantryItems(s = state) {
  if (!s.session) return [];
  return s.pantry.filter(it => it.category !== 'household' && s.session.keys.includes(canonical(it.name)));
}

// «Ya terminé»: en vez de adivinar cantidades, Nana pregunta qué se acabó.
// (Las cantidades son texto libre — «poquito», «1 kg» — y restarlas a ciegas
// dejaría la despensa peor que antes: decisión #10, corrección barata.)
export function askFinish() {
  if (!sessionPantryItems().length) { finishCooking(); return; }
  setState({ finishing: [] });
}

export function toggleRanOut(id) {
  const finishing = state.finishing.includes(id)
    ? state.finishing.filter(i => i !== id)
    : [...state.finishing, id];
  setState({ finishing });
}

export function cancelFinish() { setState({ finishing: null }); }

// Cierra la sesión: lo marcado «se acabó» sale de la despensa y se apunta
// en la lista de compras para que no se olvide.
export async function finishCooking() {
  const gone = state.pantry.filter(it => (state.finishing || []).includes(it.id));
  if (gone.length) {
    await db.pantry.bulkDelete(gone.map(g => g.id));
    await addToShop(gone.map(g => ({ name: g.name, category: g.category })), 'receta');
  }
  const names = gone.map(g => g.name.toLowerCase()).join(', ');
  withSession(null, {
    ...(await readAll()),
    finishing: null,
    openRecipe: null,
    cravings: [],
    screen: 'home',
    toast: gone.length ? `¡Buen provecho! Se acabó: ${names}. Ya lo apunté en tu lista.` : '¡Buen provecho! Tu despensa quedó igual.'
  });
}

// «Mejor no»: salir de la sesión sin tocar la despensa.
export function cancelCooking() {
  withSession(null, { finishing: null, screen: 'cook' });
}

/* ---------- Respaldo (exportar / importar JSON) ---------- */

// Descarga un archivo con toda la despensa y la lista.
export async function exportBackup() {
  const { pantry, shop } = await readAll();
  const data = { app: 'nana', version: 1, exported_at: new Date().toISOString(), pantry, shop };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nana-respaldo-${data.exported_at.slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setState({ settingsNote: `Respaldo descargado: ${pantry.length} cosas de despensa y ${shop.length} de la lista. Guárdalo fuera del celular (Drive, correo…).` });
}

// Lee un archivo de respaldo y lo deja en espera de confirmación.
export async function previewImport(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'nana' || !Array.isArray(data.pantry) || !Array.isArray(data.shop)) throw new Error('formato');
    // Solo se aceptan renglones con nombre de texto; lo demás se descarta.
    const clean = rows => rows.filter(r => r && typeof r.name === 'string' && r.name.trim());
    setState({ importPreview: { pantry: clean(data.pantry), shop: clean(data.shop) }, settingsNote: '' });
  } catch {
    setState({ importPreview: null, settingsNote: 'Ese archivo no es un respaldo de Nana. No cambié nada.' });
  }
}

export function cancelImport() { setState({ importPreview: null }); }

// Reemplaza TODO lo guardado por el contenido del respaldo.
export async function confirmImport() {
  const { pantry, shop } = state.importPreview;
  await db.transaction('rw', db.pantry, db.shop, async () => {
    await db.pantry.clear();
    await db.shop.clear();
    await db.pantry.bulkAdd(pantry.map(p => ({
      household_id: HOUSEHOLD, name: String(p.name), qty: String(p.qty || 'hay'),
      category: p.category || guessCategory(p.name), added_at: p.added_at || new Date().toISOString()
    })));
    await db.shop.bulkAdd(shop.map(s => ({
      household_id: HOUSEHOLD, name: String(s.name), qty: String(s.qty || ''), origin: s.origin || 'manual',
      category: s.category || guessCategory(s.name), checked: !!s.checked
    })));
  });
  setState({
    ...(await readAll()),
    importPreview: null,
    settingsNote: `Listo: recuperé ${pantry.length} cosas de despensa y ${shop.length} de la lista.`
  });
}
