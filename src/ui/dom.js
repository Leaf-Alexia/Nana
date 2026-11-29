// Ayudantes mínimos para construir la interfaz sin framework.
// Todo texto dinámico entra como nodo de texto (nunca innerHTML con datos
// del usuario o del LLM — regla dura de seguridad del TDD).

// el('button', { class: 'x', onClick: fn }, 'texto', otroNodo)
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'style') {
      node.style.cssText = value;
    } else if (key === 'checked') {
      node.checked = !!value;
    } else if (key === 'value') {
      node.value = value;
    } else {
      node.setAttribute(key, value);
    }
  }
  for (const child of children.flat()) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Convierte un string SVG ESTÁTICO (de icons.js) en elemento.
// Solo se usa con strings escritos en el código, jamás con datos externos.
export function svg(markup) {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim();
  return tpl.content.firstChild;
}

// Mantener presionado (long-press): llama a `fn` si el dedo se queda quieto
// sobre `node` medio segundo. Si el dedo se mueve (está scrolleando) o se
// levanta antes, no pasa nada y el toque normal sigue funcionando.
// Después de dispararse, se traga el «click» que el navegador manda al soltar,
// para que mantener presionado no cuente además como un toque.
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE_PX = 10;

export function onLongPress(node, fn) {
  let timer = null;
  let fired = false;
  let startX = 0;
  let startY = 0;

  const cancel = () => { clearTimeout(timer); timer = null; };

  node.addEventListener('pointerdown', e => {
    fired = false;
    startX = e.clientX;
    startY = e.clientY;
    cancel();
    timer = setTimeout(() => {
      fired = true;
      try { navigator.vibrate?.(15); } catch { /* sin vibración: no importa */ }
      fn();
    }, LONG_PRESS_MS);
  });
  node.addEventListener('pointermove', e => {
    if (Math.abs(e.clientX - startX) > MOVE_TOLERANCE_PX || Math.abs(e.clientY - startY) > MOVE_TOLERANCE_PX) cancel();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(type, cancel);
  // El menú del navegador (copiar, etc.) estorbaría al mantener presionado
  node.addEventListener('contextmenu', e => e.preventDefault());
  node.addEventListener('click', e => {
    if (fired) { e.stopImmediatePropagation(); e.preventDefault(); fired = false; }
  }, true);
}
