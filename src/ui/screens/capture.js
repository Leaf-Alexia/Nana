// AÑADIR A LA DESPENSA: todo en una sola pantalla (2026-11-29).
//   1. Escribes o dictas lo comprado, o tocas básicos de la canasta.
//   2. Lo entendido se junta abajo en «Por guardar», donde puedes corregir
//      la cantidad o quitar algo.
//   3. Un botón lo guarda todo.
import { el } from '../dom.js';
import { screenHead, basicsPicker } from './common.js';
import {
  setDraft, addCaptureText, addCaptureBasic, removeParsed, setParsedQty, saveParsed
} from '../../state.js';
import { categoryColor, categoryLabel } from '../../data/categories.js';

export function renderCapture(state) {
  const screen = el('div', { class: 'screen' });
  screen.append(screenHead('Añadir a la despensa'));
  const body = el('div', { class: 'screen-body' });

  // 1) Texto libre o dictado
  const textarea = el('textarea', {
    class: 'field', style: 'min-height:96px',
    'aria-label': 'Lo que compraste',
    placeholder: 'Escribe o dicta: «pollo, 6 jitomates y un kilo de arroz»',
    onInput: e => setDraft('captureDraft', e.target.value)
  });
  textarea.value = state.captureDraft;
  body.append(textarea);
  // Con Gemini conectado, entender el texto tarda un par de segundos:
  // mientras tanto el botón avisa y no se puede tocar dos veces.
  const thinking = state.busy === 'capture';
  body.append(el('button', {
    class: 'btn-secondary', style: 'background:var(--postit-yellow)',
    disabled: thinking ? '' : null,
    onClick: () => {
      if (!textarea.value.trim()) { textarea.focus(); return; }
      addCaptureText(textarea.value);
    }
  }, thinking ? 'Nana está leyendo…' : 'Apúntalo, Nana'));

  // 2) Básicos de un toque: los que no tienes ni has apuntado en esta tanda
  const picker = basicsPicker({
    exclude: [...state.pantry.map(i => i.name), ...state.parsed.map(i => i.name)],
    onPick: addCaptureBasic
  });
  if (picker) {
    body.append(el('div', { class: 'section-label' }, 'O toca lo que compraste'));
    body.append(picker);
  }

  // 3) Lo entendido, listo para guardar
  if (state.parsed.length) {
    body.append(el('div', { class: 'group-head' },
      el('span', { class: 'tape-swatch', style: 'background:var(--postit-yellow)' }),
      el('div', { class: 'group-name' }, `Por guardar (${state.parsed.length}) — corrige la cantidad si quieres`)
    ));
    state.parsed.forEach((it, i) => {
      body.append(el('div', {
        class: 'item-row',
        style: `border-left-color:${categoryColor(it.category)}`,
        title: categoryLabel(it.category)
      },
        el('span', { class: 'item-name' }, it.name),
        el('input', {
          class: 'field field--qty', style: 'margin-left:auto',
          value: it.qty === 'hay' ? '' : it.qty,
          placeholder: 'cuánto',
          'aria-label': `Cantidad de ${it.name}`,
          onInput: e => setParsedQty(i, e.target.value)
        }),
        el('button', { class: 'btn-icon', 'aria-label': `Quitar ${it.name}`, onClick: () => removeParsed(i) }, '✕')
      ));
    });
    body.append(el('div', { style: 'flex:1' }));
    body.append(el('button', { class: 'btn-primary', onClick: saveParsed },
      state.parsed.length === 1 ? 'Guardar 1 cosa en la despensa' : `Guardar ${state.parsed.length} cosas en la despensa`));
  } else {
    body.append(el('div', { class: 'postit', style: 'background:var(--postit-yellow)' },
      'Tip: el micrófono de tu teclado dicta por ti.'));
  }

  screen.append(body);
  return screen;
}
