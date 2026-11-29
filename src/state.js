// Estado de la app.
// Patrón mínimo: un objeto de estado + suscriptores que redibujan.
// Regla de guardado (paso 2): primero se escribe en la base (db.js) y luego
// se actualiza la pantalla, así lo que ves siempre es lo que quedó guardado.
// Desde el paso 3a las recetas ya no son de demostración: salen del cerebro
// local (brain.js) cruzando tu despensa real con la tabla de recetas.
// Desde el paso 3b, si hay clave de Gemini (src/llm/provider.js), Nana la usa
// para lo que las reglas no alcanzan. Patrón de TODA acción con Gemini:
// se intenta con él y, si falla, se resuelve con el cerebro local y se avisa.
import { db, HOUSEHOLD, requestPersistence } from './db.js';
import { guessCategory } from './data/categories.js';
import { sameName, capitalize, listText } from './text.js';
import {
  parseItems, suggestRecipes, recipeById, findByCraving, canonical, answerCooking,
  registerRecipe, knownTitles
} from './brain.js';
import * as llm from './llm/provider.js';
import { checkForUpdate, BUILD_STAMP } from './update.js';
import { LLM_CONFIG } from './data/config.js';

// Cuántas sugerencias se ven de entrada y cuántas suma «otras ideas».
const IDEAS_STEP = 4;
// La sesión de cocina se guarda aparte (es temporal: ver SPEC, CookingSession).
const SESSION_KEY = 'nana.cooking_session';

const state = {
  screen: 'home',      // pantalla visible: home|capture|pantry|cook|cooking|list|settings
  toast: '',           // aviso verde de Nana (flota sobre la barra de abajo)
  updateReady: false,  // hay versión nueva lista, esperando a que termines lo que haces
  busy: '',            // qué está pensando Nana con Gemini: ''|capture|craving|ideas|photo|chat|test
  brainOn: llm.hasBrain(),   // ¿hay clave de Gemini guardada?
  keyHint: llm.keyHint(),    // «••••abcd» para mostrar en Ajustes
  pantry: [],          // se llena desde la base al arrancar (loadData)
  shop: [],
  editingId: null,     // renglón de la despensa que se está editando
  quickId: null,       // renglón con el atajo de quitar abierto (mantener presionado)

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
  llmIdeas: [],        // ids de recetas inventadas por Gemini al pedir «otras ideas»
  listNote: '',        // aviso de Nana en la lista (foto leída o no)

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
  setState({ screen, toast: '', ideasNote: '', listNote: '', editingId: null, quickId: null, finishing: null, importPreview: null, settingsNote: '' });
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
  // Si la app se cerró mientras Nana «pensaba», ese globo a medias se descarta
  if (session && Array.isArray(session.chat)) session.chat = session.chat.filter(m => !m.pending);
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

export function startEdit(id) { setState({ editingId: id, quickId: null }); }

// Mantener presionado un renglón abre el atajo de quitar.
export function startQuick(id) { setState({ quickId: id, editingId: null }); }

export async function updatePantryItem(id, changes) {
  const name = changes.name.trim();
  if (!name) return;
  await db.pantry.update(id, { name, qty: changes.qty.trim() || 'hay', category: guessCategory(name) });
  setState({ ...(await readAll()), editingId: null });
}

// «Ya no tengo esto» — corrección de un toque (decisión cerrada #10).
export async function deletePantryItem(id) {
  await db.pantry.delete(id);
  setState({ ...(await readAll()), editingId: null, quickId: null });
}

// «Se acabó — apúntalo»: sale de la despensa y entra a la lista de compras.
export async function ranOut(id) {
  const item = state.pantry.find(p => p.id === id);
  if (!item) return;
  await db.pantry.delete(id);
  await addToShop([{ name: item.name, category: item.category }], 'manual');
  setState({ ...(await readAll()), editingId: null, quickId: null, toast: `Apunté ${item.name.toLowerCase()} en tu lista de compras.` });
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

// Nombres de la despensa que se le cuentan a Gemini (lo de «Hogar» no).
function pantryNames() {
  return state.pantry.filter(it => it.category !== 'household').map(it => it.name.toLowerCase());
}

// Convierte lo que regresa Gemini ({name, qty}) en renglones de la app.
function toItems(list) {
  return list.map(it => ({ name: capitalize(it.name), qty: it.qty, category: guessCategory(it.name) }));
}

// «Apúntalo, Nana»: entiende el texto escrito o dictado.
// Con Gemini entiende frases sueltas («como medio kilo de pechuga y unas
// cebollitas»); sin él, o si falla, usa las reglas locales.
export async function addCaptureText(text) {
  let items = null;
  let note = '';
  if (state.brainOn) {
    setState({ busy: 'capture' });
    try {
      items = toItems(await llm.parseGroceries(text));
    } catch (err) {
      note = `${llm.errorMessage(err)} Lo entendí con mi cerebro integrado.`;
    }
  }
  if (!items || !items.length) items = parseItems(text);
  setState({ busy: '', parsed: mergeParsed(items), captureDraft: items.length ? '' : state.captureDraft, toast: note });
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

// Foto de una lista escrita a mano o de un ticket → renglones en la lista.
// Solo funciona con Gemini (hace falta un modelo que «vea»).
export async function readShopPhoto(file) {
  if (!state.brainOn) {
    setState({ listNote: 'Ya tengo tu foto, pero para leerla necesito la clave de Gemini (se pone en Ajustes). Mientras, escríbelo aquí abajo.' });
    return;
  }
  setState({ busy: 'photo', listNote: '' });
  try {
    const image = await shrinkImage(file);
    const items = toItems(await llm.readListPhoto(image));
    if (!items.length) {
      setState({ busy: '', listNote: 'No alcancé a leer productos en esa foto. Prueba con más luz y la lista completa en el cuadro.' });
      return;
    }
    const added = await addToShop(items, 'manual');
    const count = items.length === 1 ? '1 cosa' : `${items.length} cosas`;
    let note = 'Todo lo que leí en tu foto ya estaba en la lista.';
    if (added === items.length) note = `Leí ${count} en tu foto y ya las apunté. Revisa y quita con ✕ lo que haya leído mal.`;
    else if (added) note = `Leí ${count} en tu foto y apunté ${added}; lo demás ya estaba. Revisa y quita con ✕ lo que haya leído mal.`;
    setState({ ...(await readAll()), busy: '', listNote: note });
  } catch (err) {
    setState({ busy: '', listNote: `${llm.errorMessage(err)} No apunté nada de la foto.` });
  }
}

// Achica la foto antes de mandarla (una foto de celular pesa varios MB) y
// la convierte a base64, que es como la pide Gemini.
async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LLM_CONFIG.imageMaxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const dataUrl = canvas.toDataURL('image/jpeg', LLM_CONFIG.imageQuality);
  return { mimeType: 'image/jpeg', data: dataUrl.split(',')[1] };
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
  // Ideas de Gemini: van al final, después de las de la tabla local
  const invented = s.llmIdeas
    .filter(id => !s.cravings.includes(id))
    .map(id => recipeById(id, s.pantry))
    .filter(Boolean);
  return {
    recipes: [...cravings, ...all.slice(0, s.ideasShown), ...invented],
    hasMore: all.length > s.ideasShown,
    readyCount: all.filter(r => r.missing.length === 0).length + cravings.filter(r => r.missing.length === 0).length
  };
}

// ¿Ya está en la lista de compras? (compara por ingrediente, no por letra)
export function isInShop(name, s = state) {
  const key = canonical(name);
  return s.shop.some(i => canonical(i.name) === key);
}

// El antojo entra como sugerencia arriba (rosa).
//   1. Si la tabla local tiene justo esa receta, se usa (es instantánea).
//   2. Si no cuadra del todo y hay Gemini, se le pide la receta a él.
//   3. Si Gemini falla o no hay, se usa lo más parecido de la tabla; y si
//      no hay nada parecido, Nana lo dice y ofrece apuntarlo en la lista.
export async function submitCraving(text) {
  const t = text.trim();
  if (!t || state.busy) return;
  const local = findByCraving(t, state.pantry);
  let id = local.id;
  let note = '';

  if (state.brainOn && !local.complete) {
    setState({ busy: 'craving', cravingMiss: '' });
    try {
      const recipe = await llm.inferRecipe(t, pantryNames());
      if (recipe) id = registerRecipe(recipe);
    } catch (err) {
      note = id ? `${llm.errorMessage(err)} Te dejo lo más parecido que me sé.` : llm.errorMessage(err);
    }
  }

  if (!id) {
    setState({ busy: '', cravingMiss: t, toast: note });
    return;
  }
  setState({
    busy: '',
    cravings: [id, ...state.cravings.filter(c => c !== id)],
    openRecipe: null,
    cravingMiss: '',
    toast: note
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
  setState({ ...(await readAll()), toast: `Apunté ${listText(recipe.missing)} en tu lista.` });
}

// «Recomiéndame otras cosas»: primero muestra las siguientes recetas de la
// tabla local; cuando se acaban, con Gemini inventa platillos nuevos con lo
// que hay en la despensa.
export async function askMoreIdeas() {
  if (state.busy) return;
  const { hasMore } = getCookView();
  if (hasMore) {
    setState({ ideasShown: state.ideasShown + IDEAS_STEP, ideasNote: '' });
    return;
  }
  if (!state.brainOn) {
    setState({ ideasNote: 'Con lo que hay en tu despensa, esas son todas mis ideas. Si compras algo más o me dices un antojo, te salen otras.' });
    return;
  }
  setState({ busy: 'ideas', ideasNote: '' });
  try {
    const recipes = await llm.suggestRecipes(pantryNames(), knownTitles());
    const ids = recipes.map(registerRecipe);
    setState({ busy: '', llmIdeas: [...state.llmIdeas.filter(id => !ids.includes(id)), ...ids] });
  } catch (err) {
    setState({ busy: '', ideasNote: `${llm.errorMessage(err)} Por ahora quédate con las ideas de arriba.` });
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

// Mensaje del usuario → respuesta de Nana.
// `symptom` viene cuando se tocó un botón de problema: esa respuesta sale
// siempre de la tabla local (es instantánea y no gasta internet).
// El texto libre lo contesta Gemini si está conectado, con la receta y la
// despensa como contexto; si falla, contesta el cerebro local.
export async function sendChat(text, symptom = null) {
  const t = text.trim();
  if (!t || !state.session || state.busy === 'chat') return;

  if (state.brainOn && !symptom) {
    // El mensaje aparece de inmediato, con un globo de «pensando» mientras
    // llega la respuesta.
    const before = state.session;
    setState({
      busy: 'chat',
      session: { ...before, chat: [...before.chat, { who: 'tu', text: t }, { who: 'nana', text: 'Déjame pensar…', pending: true }] }
    });
    let reply;
    try {
      reply = await llm.cookingChat(before, pantryNames(), t);
    } catch (err) {
      reply = `${llm.errorMessage(err)} Con mi cerebro integrado: ${await answerCooking(t)}`;
    }
    if (!state.session) { setState({ busy: '' }); return; }   // se salió de la sesión mientras tanto
    // El globo de «pensando» se cambia por la respuesta
    withSession({
      ...state.session,
      chat: state.session.chat.map(m => (m.pending ? { who: 'nana', text: reply } : m))
    }, { busy: '' });
    return;
  }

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
  const names = listText(gone.map(g => g.name.toLowerCase()));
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

/* ---------- Versión nueva de la app ---------- */

// Llega cuando la versión nueva ya tomó el control (update.js).
// Si no estás a media captura, la app se recarga sola. Si llevas algo
// escrito o Nana está pensando, solo se avisa: recargar te lo borraría.
export function onNewVersion() {
  const midTask = state.captureDraft.trim() || state.listDraft.trim() || state.parsed.length || state.busy;
  if (midTask) setState({ updateReady: true });
  else location.reload();
}

export function applyUpdate() { location.reload(); }

// Botón «Buscar versión nueva» de Ajustes.
export async function lookForUpdate() {
  setState({ settingsNote: 'Buscando versión nueva…' });
  const result = await checkForUpdate();
  const notes = {
    updating: 'Encontré una versión nueva. Se instala en unos segundos y la app se recarga sola.',
    current: `Ya tienes la versión más reciente (${BUILD_STAMP}).`,
    none: 'No pude buscar: revisa tu internet e inténtalo otra vez.'
  };
  setState({ settingsNote: notes[result] });
}

/* ---------- Cerebro conectado (clave de Gemini) ---------- */

// Texto del error para Ajustes: el mensaje amable y, entre paréntesis, lo
// que dijo Google tal cual (sirve para diagnosticar una clave que no jala).
function brainError(err) {
  return `${llm.errorMessage(err)}${err?.detail ? ` (Google dijo: ${err.detail})` : ''}`;
}

// Guarda la clave en este dispositivo y la prueba con una petición real.
// Si Google la rechaza, NO se queda guardada.
export async function connectBrain(key) {
  const k = key.trim();
  if (!k || state.busy) return;
  const previous = llm.getKey();
  llm.saveKey(k);
  setState({ busy: 'test', settingsNote: '' });
  try {
    await llm.testConnection();
    setState({
      busy: '', brainOn: true, keyHint: llm.keyHint(),
      settingsNote: '¡Conectada! Ya puedo entender texto libre, inventar recetas, platicar mientras cocinas y leer la foto de tu lista.'
    });
  } catch (err) {
    // Clave mala: se regresa a como estaba. Otros errores (sin internet,
    // límite) no dicen nada de la clave, así que se conserva.
    const badKey = err instanceof llm.LlmError && err.kind === 'key';
    if (badKey) { if (previous) llm.saveKey(previous); else llm.clearKey(); }
    setState({
      busy: '', brainOn: llm.hasBrain(), keyHint: llm.keyHint(),
      settingsNote: `${brainError(err)}${badKey ? ' No guardé esa clave.' : ' Guardé la clave; vuelve a probar en un momento.'}`
    });
  }
}

// Probar otra vez la clave ya guardada.
export async function testBrain() {
  if (state.busy) return;
  setState({ busy: 'test', settingsNote: '' });
  try {
    await llm.testConnection();
    setState({ busy: '', settingsNote: 'Todo bien: Gemini contesta.' });
  } catch (err) {
    setState({ busy: '', settingsNote: brainError(err) });
  }
}

// Quitar la clave: Nana vuelve a su cerebro integrado.
export function disconnectBrain() {
  llm.clearKey();
  setState({ brainOn: false, keyHint: '', settingsNote: 'Quité la clave de este dispositivo. Sigo funcionando con mi cerebro integrado.' });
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
