// LISTA DE COMPRAS: dos códigos de color a la vez, cada uno por su canal.
//   · Borde izquierdo = CATEGORÍA (qué es) — pedido del usuario 2026-07-21.
//   · Chip post-it   = ORIGEN (por qué está aquí), siempre con su palabra.
// Tres formas de apuntar algo (2026-11-29): escribirlo, tocar un básico de
// la canasta, o que Nana mande el faltante de una receta.
import { el, svg } from '../dom.js';
import { ICONS } from '../icons.js';
import { screenHead, addRow, basicsPicker, nanaNote } from './common.js';
import { toggleShopItem, buyDone, addShopText, addShopBasic, deleteShopItem, readShopPhoto } from '../../state.js';
import { categoryColor, categoryLabel } from '../../data/categories.js';
import { ORIGINS, originColor } from '../../data/origins.js';

export function renderList(state) {
  const screen = el('div', { class: 'screen' });

  const pending = state.shop.filter(i => !i.checked);
  const cart = state.shop.filter(i => i.checked);

  const head = screenHead('Lista de compras');
  head.append(el('span', {
    class: 'chip chip--tilt-r',
    style: 'margin-left:auto;background:var(--origin-manual)'
  }, `${pending.length} por comprar`));
  screen.append(head);

  const body = el('div', { class: 'screen-body', style: 'gap:11px' });

  // ESCANEAR LISTA (pregunta #8, 2026-11-07): botón de cámara en el encabezado.
  // Sin el atributo `capture`, Android ofrece elegir entre tomar foto o subir
  // una de la galería. La foto la lee Gemini (paso 3b); sin clave, Nana
  // avisa que la necesita.
  const photoInput = el('input', {
    type: 'file', accept: 'image/*', style: 'display:none',
    onChange: (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) readShopPhoto(file);
    }
  });
  head.append(photoInput, el('button', {
    class: 'btn-back', 'aria-label': 'Escanear lista con foto',
    disabled: state.busy === 'photo' ? '' : null,
    onClick: () => photoInput.click()
  }, svg(ICONS.camera)));

  // Aviso de Nana sobre la foto (leyéndola, resultado o por qué no pudo)
  if (state.busy === 'photo') body.append(nanaNote('Estoy leyendo tu foto… dame unos segundos.'));
  else if (state.listNote) body.append(nanaNote(state.listNote));

  // 1) Escribir lo que falta (una cosa o varias con comas)
  body.append(addRow({
    placeholder: 'Apunta algo: «leche, pan»',
    ariaLabel: 'Apuntar en la lista',
    button: 'Apuntar',
    buttonColor: 'var(--origin-manual)',
    draftKey: 'listDraft',
    onSubmit: addShopText
  }));

  // 2) Básicos de un toque: solo los que NO tienes ni has apuntado ya
  const picker = basicsPicker({
    exclude: [...state.shop.map(i => i.name), ...state.pantry.map(i => i.name)],
    onPick: addShopBasic
  });
  if (picker) {
    body.append(el('div', { class: 'section-label' }, 'Básicos que no tienes — un toque y se apuntan'));
    body.append(picker);
  }

  // Lista vacía: Nana explica de dónde se llena
  if (!state.shop.length) {
    body.append(nanaNote('Tu lista está vacía. Escribe arriba, toca un básico, o desde «Cocinar hoy» te apunto lo que le falte a una receta.'));
  }

  const row = (it, done) => el('label', {
    class: `item-row${done ? ' done' : ''}`,
    style: `border-left-color:${categoryColor(it.category)};cursor:pointer`,
    title: categoryLabel(it.category)
  },
    el('input', {
      type: 'checkbox', checked: done, 'aria-label': it.name,
      onChange: () => toggleShopItem(it)
    }),
    el('span', { class: 'item-name' }, it.name),
    it.qty ? el('span', { style: 'color:var(--ink-soft);font-size:14px' }, it.qty) : null,
    el('span', {
      class: `chip ${done ? '' : 'chip--tilt-l'}`,
      style: `margin-left:auto;background:${originColor(it.origin)};font-size:12px;flex:none`
    }, ORIGINS[it.origin]?.shortLabel || 'tú'),
    el('button', {
      class: 'btn-icon', 'aria-label': `Quitar ${it.name} de la lista`,
      onClick: (e) => { e.preventDefault(); deleteShopItem(it.id); }
    }, '✕')
  );

  if (pending.length) {
    body.append(el('div', { class: 'section-label' }, 'Por comprar — palomea en el súper'));
    pending.forEach(it => body.append(row(it, false)));
  }

  if (cart.length) {
    body.append(el('div', { class: 'group-head', style: 'margin-top:10px' },
      el('span', { class: 'tape-swatch', style: 'background:var(--origin-manual);transform:rotate(2deg)' }),
      el('div', { class: 'group-name' }, 'Ya en el carrito')
    ));
    cart.forEach(it => body.append(row(it, true)));
  }

  // Leyenda de orígenes (cada color con su palabra), solo si hay algo que explicar
  if (state.shop.length) {
    body.append(el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;font-size:12.5px;margin-top:4px' },
      Object.values(ORIGINS).map(o =>
        el('span', { class: 'chip', style: `background:var(${o.cssVar})` }, o.label)
      )
    ));
  }

  body.append(el('div', { style: 'flex:1' }));

  // El botón de cierre solo aparece cuando ya hay algo en el carrito
  if (cart.length) {
    body.append(el('button', { class: 'btn-primary', onClick: buyDone },
      cart.length === 1 ? 'Ya compré — pasa 1 cosa a la despensa' : `Ya compré — pasa ${cart.length} cosas a la despensa`));
  }

  screen.append(body);
  return screen;
}
