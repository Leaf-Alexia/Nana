// COCINANDO: la receta como guía palomeable + chat temporal con Nana.
// El chat vive solo mientras dura la sesión (decisión de la sesión de cocina).
// Los botones de problema contestan de un toque con la tabla local de
// diagnósticos. El texto libre lo contesta Gemini si hay clave (sabe qué
// receta haces y qué hay en tu despensa); sin clave, la tabla local.
// Al terminar pregunta qué se acabó en vez de restar cantidades a ciegas.
import { el } from '../dom.js';
import { nanaNote, addRow } from './common.js';
import {
  go, sendChat, toggleStep, askFinish, toggleRanOut, cancelFinish, finishCooking,
  cancelCooking, sessionPantryItems
} from '../../state.js';
import { QUICK_PROBLEMS } from '../../brain.js';
import { categoryColor } from '../../data/categories.js';

export function renderCooking(state) {
  const screen = el('div', { class: 'screen' });
  const session = state.session;

  screen.append(el('div', { class: 'screen-head' },
    el('button', { class: 'btn-back', onClick: () => go('home'), 'aria-label': 'Regresar al inicio' }, '←'),
    el('div', { class: 'screen-title', style: 'font-size:21px;line-height:1.2' },
      session ? `Cocinando: ${session.title.toLowerCase()}` : 'Cocinando')
  ));

  const body = el('div', { class: 'screen-body', style: 'gap:10px' });

  // Sin sesión (por ejemplo, se llegó aquí después de terminar)
  if (!session) {
    body.append(nanaNote('Ahorita no estás cocinando nada.'));
    body.append(el('button', { class: 'btn-primary', onClick: () => go('cook') }, 'Ver qué cocinar hoy'));
    screen.append(body);
    return screen;
  }

  // ---- Cierre: ¿qué se acabó? ----
  if (state.finishing) {
    body.append(nanaNote('¡Listo! ¿Se acabó algo de lo que usaste? Palomea lo que ya no queda; lo quito de tu despensa y lo apunto en la lista.'));
    for (const it of sessionPantryItems(state)) {
      body.append(el('label', {
        class: 'item-row', style: `border-left-color:${categoryColor(it.category)};cursor:pointer`
      },
        el('input', {
          type: 'checkbox', checked: state.finishing.includes(it.id),
          'aria-label': `Se acabó ${it.name}`, onChange: () => toggleRanOut(it.id)
        }),
        el('span', { class: 'item-name' }, it.name),
        el('span', { class: 'qty' }, state.finishing.includes(it.id) ? 'se acabó' : it.qty)
      ));
    }
    body.append(el('div', { style: 'flex:1' }));
    body.append(el('button', { class: 'btn-primary', onClick: finishCooking },
      state.finishing.length ? `Listo — se acabaron ${state.finishing.length}` : 'Listo — no se acabó nada'));
    body.append(el('button', { class: 'btn-secondary', onClick: cancelFinish }, 'Sigo cocinando'));
    screen.append(body);
    return screen;
  }

  // ---- Pasos palomeables (borde verde = voz de Nana) ----
  session.steps.forEach((s, i) => {
    const done = session.done.includes(i);
    body.append(el('label', { class: `item-row step-row${done ? ' done' : ''}` },
      el('input', { type: 'checkbox', checked: done, 'aria-label': `Paso ${i + 1} hecho`, onChange: () => toggleStep(i) }),
      el('span', { class: 'item-name' }, s)
    ));
  });

  // ---- Chat ----
  body.append(el('div', { class: 'group-head' },
    el('span', { class: 'tape-swatch', style: 'background:var(--nana)' }),
    el('div', { class: 'group-name' }, '¿Algo salió mal? Dile a Nana')
  ));

  body.append(el('div', { class: 'picks' },
    QUICK_PROBLEMS.map(p => el('button', { class: 'pick', onClick: () => sendChat(p.label, p.symptom) }, p.label))
  ));

  for (const m of session.chat) {
    body.append(el('div', {
      class: `bubble ${m.who === 'nana' ? 'bubble--nana' : 'bubble--user'}`,
      style: m.pending ? 'opacity:.6' : ''
    }, m.text));
  }

  body.append(addRow({
    placeholder: state.brainOn ? 'Pregúntale lo que sea de la receta…' : '«se me pasó de sal»…',
    ariaLabel: 'Mensaje para Nana',
    button: 'Enviar',
    buttonColor: 'var(--nana)',
    onSubmit: text => sendChat(text)
  }));

  body.append(el('div', { style: 'flex:1' }));
  body.append(el('button', { class: 'btn-primary', onClick: askFinish }, 'Ya terminé de cocinar'));
  body.append(el('button', {
    style: 'background:none;border:none;font-size:14px;color:var(--ink-soft);text-decoration:underline;cursor:pointer;min-height:44px',
    onClick: cancelCooking
  }, 'Mejor no lo cocino (no cambia tu despensa)'));

  screen.append(body);
  return screen;
}
