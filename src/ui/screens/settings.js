// AJUSTES: respaldo de datos y estado del cerebro de Nana.
// El respaldo (exportar / importar JSON) ya funciona: es la única red de
// seguridad de una app local-first — perder el celular no debe ser perder
// la despensa. La conexión con Gemini es el paso 3b y todavía no existe:
// por eso aquí no hay campos que aparenten funcionar.
import { el } from '../dom.js';
import { screenHead, nanaNote } from './common.js';
import { exportBackup, previewImport, confirmImport, cancelImport } from '../../state.js';

export function renderSettings(state) {
  const screen = el('div', { class: 'screen' });
  screen.append(screenHead('Ajustes'));
  const body = el('div', { class: 'screen-body', style: 'gap:11px' });

  body.append(sectionTitle('Mis datos'));
  body.append(el('div', { class: 'empty-hint' },
    `Todo vive solo en este dispositivo: ${state.pantry.length} cosas en la despensa y ${state.shop.length} en la lista.`));

  if (state.settingsNote) body.append(nanaNote(state.settingsNote));

  if (state.importPreview) {
    // Confirmación antes de reemplazar: importar borra lo que hay ahora
    const p = state.importPreview;
    body.append(el('div', { class: 'postit', style: 'background:var(--origin-antojo);align-self:stretch;font-size:14.5px' },
      `El respaldo trae ${p.pantry.length} cosas de despensa y ${p.shop.length} de la lista. Si lo recupero, REEMPLAZA lo que tienes ahora (${state.pantry.length} y ${state.shop.length}).`));
    body.append(el('button', { class: 'btn-primary', onClick: confirmImport }, 'Sí, recupera el respaldo'));
    body.append(el('button', { class: 'btn-secondary', onClick: cancelImport }, 'No, déjalo como está'));
  } else {
    const fileInput = el('input', {
      type: 'file', accept: 'application/json,.json', style: 'display:none',
      onChange: e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) previewImport(file);
      }
    });
    body.append(fileInput);
    body.append(el('button', { class: 'btn-secondary', onClick: exportBackup }, 'Descargar respaldo'));
    body.append(el('button', { class: 'btn-secondary', style: 'background:var(--paper)', onClick: () => fileInput.click() },
      'Recuperar un respaldo'));
  }

  body.append(sectionTitle('Cerebro de Nana'));
  body.append(el('div', { class: 'postit', style: 'background:var(--postit-yellow);font-size:14px;align-self:stretch' },
    'Hoy uso mi cerebro integrado: funciona sin internet y sin clave. Entiendo tus compras, cruzo tu despensa con mis recetas y sé arreglar accidentes de cocina. Lo que aún no hago (leer fotos, platicar libre, inventar recetas nuevas) llegará cuando se pueda conectar una clave gratuita de Gemini.'));

  screen.append(body);
  return screen;
}

function sectionTitle(text) {
  return el('div', {
    style: 'font-family:var(--font-nana);font-size:16px;font-weight:700;color:var(--ink-soft);margin-top:6px'
  }, text);
}
