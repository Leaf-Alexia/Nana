// COCINAR HOY: Nana cruza tu despensa con su tabla de recetas (cerebro
// local, sin internet). El antojo se dice aquí mismo.
//   · Cinta verde = sale completa con lo que hay.
//   · Cinta rosa  = es un antojo o le falta algo (un toque lo manda a la lista).
// Los ingredientes de «Usas:» llevan su color de categoría (pedido 2026-07-21).
import { el } from '../dom.js';
import { screenHead, addRow, nanaNote } from './common.js';
import {
  go, getCookView, isInShop, submitCraving, sendCravingToList, dismissCraving,
  toggleRecipe, sendMissing, startCooking, askMoreIdeas, setState
} from '../../state.js';
import { guessCategory, categoryColor } from '../../data/categories.js';
import { listText } from '../../text.js';

export function renderCook(state) {
  const screen = el('div', { class: 'screen' });
  screen.append(screenHead('Cocinar hoy'));
  const body = el('div', { class: 'screen-body' });

  const { recipes, hasMore } = getCookView(state);

  // Despensa vacía: sin ingredientes no hay nada que cruzar
  if (!state.pantry.length) {
    body.append(nanaNote('Todavía no sé qué hay en tu cocina. Apunta lo que tienes y te digo qué puedes hacer hoy.'));
    body.append(el('button', { class: 'btn-primary', onClick: () => go('capture') }, 'Añadir a la despensa'));
  }

  // Caja del antojo
  body.append(addRow({
    placeholder: '«Se me antoja…»',
    ariaLabel: 'Se me antoja',
    button: 'Díselo',
    buttonColor: 'var(--origin-antojo)',
    onSubmit: submitCraving
  }));

  if (state.busy === 'craving') body.append(nanaNote('Déjame pensar cómo se prepara eso…'));

  // Antojo que Nana no se sabe: respuesta honesta + salida útil
  if (state.cravingMiss) {
    body.append(nanaNote(`«${state.cravingMiss}» todavía no me lo sé preparar. Si quieres lo apunto en tu lista para que no se te olvide.`));
    body.append(el('div', { style: 'display:flex;gap:8px' },
      el('button', { class: 'btn-secondary', style: 'flex:1;background:var(--origin-antojo)', onClick: sendCravingToList }, 'Apúntalo en la lista'),
      el('button', { class: 'btn-secondary', style: 'flex:1;background:var(--paper)', onClick: () => setState({ cravingMiss: '' }) }, 'No, gracias')
    ));
  }

  if (state.pantry.length && !recipes.length) {
    body.append(nanaNote('Con lo que hay no me sale ninguna receta completa. Dime un antojo o apunta más cosas en tu despensa.'));
  }

  // Tarjetas de sugerencia
  for (const r of recipes) {
    const pendingMissing = r.missing.filter(m => !isInShop(m, state));
    const tapeColor = (r.antojo || r.missing.length) ? 'var(--origin-antojo)' : 'var(--nana)';

    const card = el('div', { class: 'note note--round', style: 'display:flex;flex-direction:column;gap:8px' },
      el('span', { class: 'tape tape--small', style: `background:${tapeColor};transform:rotate(-3deg)` }),
      el('div', { style: 'display:flex;align-items:baseline;gap:8px;margin-top:2px' },
        el('div', { style: 'font-family:var(--font-nana);font-size:20px;font-weight:700' }, r.title),
        el('span', { style: 'margin-left:auto;font-size:13px;color:var(--ink-soft);flex:none' }, `~${r.minutes} min`)
      )
    );
    // Etiquetas: de dónde salió la tarjeta (tu antojo / idea de Gemini)
    if (r.fromGemini && !r.antojo) {
      card.append(el('span', { class: 'chip', style: 'background:var(--postit-yellow);align-self:flex-start' }, 'idea nueva'));
    }
    if (r.antojo) {
      card.append(el('div', { style: 'display:flex;align-items:center;gap:8px' },
        el('span', { class: 'chip', style: 'background:var(--origin-antojo)' }, 'tu antojo'),
        el('button', {
          style: 'margin-left:auto;background:none;border:none;font-size:13px;color:var(--ink-soft);text-decoration:underline;cursor:pointer;min-height:32px',
          onClick: () => dismissCraving(r.id)
        }, 'quitar')
      ));
    }

    // «Usas:» con cada ingrediente en chip de su categoría
    if (r.uses.length) {
      card.append(el('div', { style: 'display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:14.5px;color:var(--ink-soft)' },
        'Usas:',
        r.uses.map(name => el('span', {
          style: `background:${categoryColor(guessCategory(name))};border:1px solid rgba(0,0,0,.15);border-radius:5px;padding:2px 8px;font-size:13px;color:var(--ink)`
        }, name))
      ));
    }
    if (r.side.length) {
      card.append(el('div', { style: 'font-size:13.5px;color:var(--ink-soft)' }, `Va bien con: ${r.side.join(' o ')}`));
    }

    // Estado de faltantes
    const badge = 'font-size:14px;align-self:flex-start;padding:5px 12px;border-radius:6px;text-align:left';
    if (!r.missing.length) {
      card.append(el('div', { style: `${badge};background:var(--nana);border:1px solid rgba(0,0,0,.2)` }, '✓ No te falta nada'));
    } else if (pendingMissing.length) {
      card.append(el('button', {
        style: `${badge};background:var(--origin-antojo);border:1.5px solid rgba(0,0,0,.25);cursor:pointer;min-height:44px`,
        onClick: () => sendMissing(r.id)
      }, `Te falta: ${listText(r.missing)} — toca y va a la lista`));
    } else {
      card.append(el('div', { style: `${badge};background:var(--origin-manual);border:1px solid rgba(0,0,0,.2)` },
        r.missing.length === 1 ? `✓ ${r.missing[0]} ya está en tu lista` : `✓ ${listText(r.missing)} ya están en tu lista`));
    }

    // Pasos (abiertos o botón «Ver pasos»)
    if (state.openRecipe === r.id) {
      card.append(el('div', { style: 'display:flex;flex-direction:column;gap:7px;margin-top:2px' },
        r.steps.map(s => el('div', {
          style: 'background:var(--paper);border:1.5px solid var(--ink-soft);border-radius:8px;padding:9px 12px;font-size:14.5px'
        }, s)),
        el('button', { class: 'btn-primary', style: 'min-height:54px;font-size:17px;margin-top:4px', onClick: () => startCooking(r.id) },
          r.missing.length ? 'Voy a cocinarlo de todos modos' : 'Voy a cocinar esto'),
        el('button', { class: 'btn-secondary', style: 'min-height:44px;background:var(--paper)', onClick: () => toggleRecipe(r.id) }, 'Cerrar pasos')
      ));
    } else {
      card.append(el('button', {
        class: 'btn-secondary', style: 'min-height:48px;background:var(--paper)',
        onClick: () => toggleRecipe(r.id)
      }, 'Ver pasos'));
    }

    body.append(card);
  }

  // Respuesta de Nana al pedir más ideas (post-it verde = su voz)
  if (state.busy === 'ideas') body.append(nanaNote('Estoy pensando qué más sale con lo que tienes…'));
  if (state.ideasNote) body.append(nanaNote(state.ideasNote));

  // El botón de más ideas: mientras queden recetas de la tabla las muestra;
  // cuando se acaban, con Gemini conectado inventa platillos nuevos.
  if (state.pantry.length && state.busy !== 'ideas' && (hasMore || state.brainOn || !state.ideasNote)) {
    body.append(el('button', { class: 'btn-secondary', onClick: askMoreIdeas },
      !hasMore && state.brainOn ? 'Invéntame algo nuevo, Nana' : 'Recomiéndame otras cosas, Nana'));
  }

  screen.append(body);
  return screen;
}
