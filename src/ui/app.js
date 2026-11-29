// Cascarón de la app: enruta pantallas, pinta el aviso de Nana y la
// navegación inferior.
import { el, svg } from './dom.js';
import { ICONS } from './icons.js';
import { getState, subscribe, go, applyUpdate } from '../state.js';
import { renderHome } from './screens/home.js';
import { renderCapture } from './screens/capture.js';
import { renderPantry } from './screens/pantry.js';
import { renderCook } from './screens/cook.js';
import { renderCooking } from './screens/cooking.js';
import { renderList } from './screens/list.js';
import { renderSettings } from './screens/settings.js';

const SCREENS = {
  home: renderHome,
  capture: renderCapture,
  pantry: renderPantry,
  cook: renderCook,
  cooking: renderCooking,
  list: renderList,
  settings: renderSettings
};

// Pestañas de la barra inferior; «capture» cuenta como Despensa.
// «Cocinar» tiene pestaña propia (2026-11-29): es la acción principal de la
// app y antes solo se llegaba a ella pasando por Inicio.
const NAV_TABS = [
  { key: 'home', label: 'Inicio', icon: ICONS.home, matches: ['home'] },
  { key: 'cook', label: 'Cocinar', icon: ICONS.pot, matches: ['cook', 'cooking'] },
  { key: 'pantry', label: 'Despensa', icon: ICONS.pantry, matches: ['pantry', 'capture'] },
  { key: 'list', label: 'Lista', icon: ICONS.list, matches: ['list'] },
  { key: 'settings', label: 'Ajustes', icon: ICONS.settings, matches: ['settings'] }
];

// Cuánto dura a la vista un aviso de Nana antes de quitarse solo.
const TOAST_MS = 4500;

export function mountApp(root) {
  let lastScreen = null;
  let toastTimer = null;
  let toastShown = '';

  function render(state) {
    // Al redibujar la MISMA pantalla (palomear algo, abrir una receta) se
    // conserva dónde ibas leyendo; sin esto la lista brincaba hasta arriba.
    const previous = root.querySelector('.screen');
    const keepScroll = previous && lastScreen === state.screen ? previous.scrollTop : 0;

    root.replaceChildren();

    const renderScreen = SCREENS[state.screen] || renderHome;
    const screen = renderScreen(state);
    root.append(screen);

    // Versión nueva lista (solo aparece si estabas a media captura; si no,
    // la app ya se habría recargado sola)
    if (state.updateReady) {
      root.append(el('div', { class: 'toast', style: 'display:flex;align-items:center;gap:10px;background:var(--postit-yellow)' },
        el('span', { style: 'flex:1' }, 'Hay una versión nueva de Nana.'),
        el('button', { class: 'btn-secondary', style: 'min-height:44px;padding:0 14px', onClick: applyUpdate }, 'Actualizar')
      ));
    }

    // Aviso de Nana: flota sobre la barra y se quita solo
    if (state.toast) {
      root.append(el('div', { class: 'toast', role: 'status' }, state.toast));
      if (state.toast !== toastShown) {
        clearTimeout(toastTimer);
        // Se quita el aviso directo de la pantalla, SIN redibujar: redibujar
        // a media escritura cerraría el teclado del celular.
        toastTimer = setTimeout(() => {
          toastShown = '';
          getState().toast = '';
          root.querySelector('.toast[role="status"]')?.remove();
        }, TOAST_MS);
      }
    } else {
      clearTimeout(toastTimer);
    }
    toastShown = state.toast;

    const nav = el('nav', { class: 'nav' });
    for (const tab of NAV_TABS) {
      // Con una receta en curso, «Cocinar» regresa a esa sesión
      const target = tab.key === 'cook' && state.session ? 'cooking' : tab.key;
      nav.append(el('button', {
        class: tab.matches.includes(state.screen) ? 'active' : '',
        onClick: () => go(target)
      }, svg(tab.icon), tab.label));
    }
    root.append(nav);

    screen.scrollTop = keepScroll;
    lastScreen = state.screen;
  }

  subscribe(render);
  render(getState());
}
