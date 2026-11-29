// DESPENSA: lo que hay, agrupado por categoría.
// El color de categoría aparece en la cinta del grupo Y en el borde de cada
// renglón — el color dice QUÉ es cada cosa (pedido del usuario, 2026-07-21).
// Tocar un renglón lo abre con tres salidas: guardar el cambio, «se acabó»
// (pasa a la lista de compras) o «ya no tengo esto» (solo se borra).
// Mantenerlo presionado es el atajo para quitar sin pasar por la edición
// (pedido del usuario, 2026-11-29).
import { el, onLongPress } from '../dom.js';
import { screenHead, nanaNote } from './common.js';
import { go, startEdit, startQuick, setState, updatePantryItem, deletePantryItem, ranOut } from '../../state.js';
import { CATEGORIES, categoryColor } from '../../data/categories.js';

export function renderPantry(state) {
  const screen = el('div', { class: 'screen' });

  const head = screenHead('Despensa');
  head.append(el('span', {
    class: 'chip chip--tilt-l',
    style: 'margin-left:auto;background:var(--postit-yellow)'
  }, state.pantry.length === 1 ? '1 cosa' : `${state.pantry.length} cosas`));
  screen.append(head);

  const body = el('div', { class: 'screen-body', style: 'gap:10px' });

  // El botón de agregar va arriba: es lo que más se hace en esta pantalla
  body.append(el('button', { class: 'btn-ghost', onClick: () => go('capture') }, '＋ Añadir lo que compré'));

  // Despensa vacía (primer uso): Nana invita a registrar la compra.
  if (!state.pantry.length) {
    body.append(nanaNote('Tu despensa está vacía. Cuéntame qué compraste y yo lo acomodo; con eso ya te digo qué cocinar.'));
  } else {
    body.append(el('div', { class: 'empty-hint' }, 'Toca algo para corregirlo. Mantenlo presionado para quitarlo rápido.'));
  }

  // Grupos en el orden del catálogo. Lo que traiga una categoría desconocida
  // (por ejemplo de un respaldo viejo) se muestra con los básicos.
  const known = CATEGORIES.map(c => c.key);
  for (const cat of CATEGORIES) {
    const items = state.pantry.filter(it =>
      it.category === cat.key || (cat.key === 'staples' && !known.includes(it.category)));
    if (!items.length) continue;

    body.append(el('div', { class: 'group-head' },
      el('span', { class: 'tape-swatch', style: `background:${categoryColor(cat.key)}` }),
      el('div', { class: 'group-name' }, cat.label)
    ));

    for (const it of items) {
      const border = `min-height:54px;border-left-color:${categoryColor(cat.key)}`;

      // Modo edición: nombre + cantidad y las tres salidas
      if (state.editingId === it.id) {
        const nameIn = el('input', { class: 'field', value: it.name, 'aria-label': 'Nombre', style: 'min-height:44px;flex:2;min-width:0' });
        const qtyIn = el('input', { class: 'field', value: it.qty, 'aria-label': 'Cantidad', placeholder: 'cuánto', style: 'min-height:44px;flex:1;min-width:0' });
        const save = () => updatePantryItem(it.id, { name: nameIn.value, qty: qtyIn.value });
        nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
        qtyIn.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
        body.append(el('div', { class: 'item-row', style: `${border};flex-wrap:wrap;gap:8px` },
          nameIn, qtyIn,
          el('div', { style: 'display:flex;gap:8px;width:100%' },
            el('button', { class: 'btn-secondary', style: 'flex:1', onClick: save }, 'Guardar'),
            el('button', { class: 'btn-secondary', style: 'flex:1;background:var(--paper)', onClick: () => setState({ editingId: null }) }, 'Cancelar')
          ),
          el('button', { class: 'btn-secondary', style: 'width:100%;background:var(--origin-manual)',
            onClick: () => ranOut(it.id) }, 'Se acabó — apúntalo en la lista'),
          el('button', { class: 'btn-ghost', style: 'width:100%;min-height:48px',
            onClick: () => deletePantryItem(it.id) }, 'Ya no tengo esto (solo quitar)')
        ));
        continue;
      }

      // Atajo de quitar (se abre al mantener presionado): dos salidas y cancelar
      if (state.quickId === it.id) {
        body.append(el('div', { class: 'item-row', style: `${border};flex-wrap:wrap;gap:8px` },
          el('span', { class: 'item-name', style: 'flex:1' }, it.name),
          el('button', { class: 'btn-icon', 'aria-label': 'Cancelar', onClick: () => setState({ quickId: null }) }, '✕'),
          el('div', { style: 'display:flex;gap:8px;width:100%' },
            quickButton('Se acabó — a la lista', 'var(--origin-manual)', () => ranOut(it.id)),
            quickButton('Solo quitar', 'var(--paper)', () => deletePantryItem(it.id))
          )
        ));
        continue;
      }

      // Renglón normal: tocarlo abre la edición; mantenerlo presionado, el atajo
      const rowBtn = el('button', {
        class: 'item-row item-row--press', style: `${border};width:100%;text-align:left;cursor:pointer`,
        'aria-label': `Editar ${it.name}`, onClick: () => startEdit(it.id)
      },
        el('span', { class: 'item-name' }, it.name),
        el('span', { class: 'qty' }, it.qty)
      );
      onLongPress(rowBtn, () => startQuick(it.id));
      body.append(rowBtn);
    }
  }

  // Puente a la siguiente acción natural: ya hay comida, ¿qué se cocina?
  if (state.pantry.length) {
    body.append(el('div', { style: 'flex:1' }));
    body.append(el('button', { class: 'btn-primary', onClick: () => go('cook') }, '¿Qué cocino con esto?'));
  }

  screen.append(body);
  return screen;
}

// Botón del atajo de quitar. Solo actúa si el toque EMPEZÓ en el botón: el
// menú aparece debajo del dedo que todavía está presionando, y sin este
// candado al soltar se podría borrar algo sin querer.
function quickButton(text, background, action) {
  let armed = false;
  return el('button', {
    class: 'btn-secondary', style: `flex:1;background:${background}`,
    onPointerdown: () => { armed = true; },
    onKeydown: () => { armed = true; },
    onClick: () => { if (armed) action(); }
  }, text);
}
