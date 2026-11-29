// Piezas compartidas entre pantallas.
import { el } from '../dom.js';
import { go, getState, setState } from '../../state.js';
import { BASICS, BASICS_VISIBLE } from '../../data/basics.js';
import { categoryColor } from '../../data/categories.js';
import { sameName } from '../../text.js';

// Encabezado con botón de regreso y título
export function screenHead(title, backTo = 'home') {
  return el('div', { class: 'screen-head' },
    el('button', { class: 'btn-back', onClick: () => go(backTo), 'aria-label': 'Regresar' }, '←'),
    el('div', { class: 'screen-title' }, title)
  );
}

// Post-it verde con la voz de Nana (avisos y pantallas vacías).
export function nanaNote(text) {
  return el('div', {
    class: 'postit',
    style: 'background:var(--nana);box-shadow:var(--shadow-note);font-family:var(--font-nana);align-self:stretch'
  }, text);
}

// Fila de «escribir + botón». Enter hace lo mismo que el botón.
//   draftKey: dónde se guarda lo escrito para no perderlo al redibujar.
export function addRow({ placeholder, button, draftKey, onSubmit, buttonColor, ariaLabel }) {
  const input = el('input', {
    type: 'text', class: 'field', placeholder, 'aria-label': ariaLabel || placeholder,
    value: draftKey ? getState()[draftKey] : '',
    enterkeyhint: 'done',
    onInput: e => { if (draftKey) getState()[draftKey] = e.target.value; },
    onKeydown: e => { if (e.key === 'Enter') submit(); }
  });
  function submit() {
    const text = input.value;
    if (!text.trim()) { input.focus(); return; }
    input.value = '';
    if (draftKey) getState()[draftKey] = '';
    onSubmit(text);
  }
  return el('div', { class: 'add-row' },
    input,
    el('button', {
      class: 'btn-secondary',
      style: buttonColor ? `background:${buttonColor}` : '',
      onClick: submit
    }, button)
  );
}

// Botones de un toque con los básicos de la canasta.
//   exclude: nombres que ya no hace falta ofrecer (ya están en la lista…).
//   onPick:  qué hacer al tocar uno.
// Muestra los primeros y un «más básicos» para ver el resto.
export function basicsPicker({ exclude, onPick }) {
  const state = getState();
  const available = BASICS.filter(b => !exclude.some(name => sameName(name, b.name)));
  if (!available.length) return null;
  const visible = state.showAllBasics ? available : available.slice(0, BASICS_VISIBLE);

  const picks = el('div', { class: 'picks' },
    visible.map(b => el('button', { class: 'pick', 'aria-label': `Agregar ${b.name}`, onClick: () => onPick(b) },
      el('span', { class: 'dot', style: `background:${categoryColor(b.category)}` }),
      `+ ${b.name}`
    ))
  );
  if (available.length > BASICS_VISIBLE) {
    picks.append(el('button', {
      class: 'pick pick--more',
      onClick: () => setState({ showAllBasics: !state.showAllBasics })
    }, state.showAllBasics ? 'menos' : `más básicos (${available.length - BASICS_VISIBLE})`));
  }
  return picks;
}
