// AJUSTES: cerebro de Nana (clave de Gemini) y respaldo de datos.
//   · La clave es opcional (decisión #11): sin ella Nana funciona con su
//     cerebro integrado. Se guarda SOLO en este dispositivo y no entra en
//     el respaldo.
//   · El respaldo (exportar / importar JSON) es la red de seguridad de una
//     app local-first: perder el celular no debe ser perder la despensa.
import { el } from '../dom.js';
import { screenHead, nanaNote } from './common.js';
import {
  exportBackup, previewImport, confirmImport, cancelImport,
  connectBrain, testBrain, disconnectBrain, lookForUpdate
} from '../../state.js';
import { BUILD_STAMP } from '../../update.js';

// Dónde se saca la clave gratuita (verificado 2026-11-29).
const KEY_URL = 'https://aistudio.google.com/apikey';

export function renderSettings(state) {
  const screen = el('div', { class: 'screen' });
  screen.append(screenHead('Ajustes'));
  const body = el('div', { class: 'screen-body', style: 'gap:11px' });

  // Respuesta de Nana a la última acción (conexión, respaldo…)
  if (state.settingsNote) body.append(nanaNote(state.settingsNote));

  /* ---- Cerebro de Nana ---- */
  body.append(sectionTitle('Cerebro de Nana'));
  const testing = state.busy === 'test';

  if (state.brainOn) {
    body.append(el('div', { class: 'postit', style: 'background:var(--nana);font-size:14px;align-self:stretch' },
      `Gemini conectado (clave ${state.keyHint}). Entiendo texto libre, invento recetas con lo que hay, platico mientras cocinas y leo la foto de tu lista. Si un día no hay internet, sigo con mi cerebro integrado.`));
    body.append(el('button', { class: 'btn-secondary', disabled: testing ? '' : null, onClick: testBrain },
      testing ? 'Probando…' : 'Probar conexión'));
    body.append(el('button', { class: 'btn-secondary', style: 'background:var(--paper)', onClick: disconnectBrain },
      'Quitar la clave de este dispositivo'));
  } else {
    body.append(el('div', { class: 'postit', style: 'background:var(--postit-yellow);font-size:14px;align-self:stretch' },
      'Hoy uso mi cerebro integrado: funciona sin internet y sin clave. Con una clave gratuita de Gemini además entiendo texto libre, invento recetas nuevas, platico mientras cocinas y leo la foto de tu lista.'));

    // Paso a paso corto para sacar la clave
    body.append(el('div', { style: 'font-size:14.5px;display:flex;flex-direction:column;gap:5px' },
      el('div', {}, '1. Abre ',
        el('a', { href: KEY_URL, target: '_blank', rel: 'noopener noreferrer', style: 'color:var(--ink);font-weight:700' }, 'aistudio.google.com/apikey'),
        ' con tu cuenta de Google.'),
      el('div', {}, '2. Crea una clave («Create API key») y cópiala.'),
      el('div', {}, '3. Pégala aquí abajo y toca «Guardar y probar».')
    ));

    const keyInput = el('input', {
      type: 'password', class: 'field', style: 'font-size:15px',
      placeholder: 'Pega aquí tu clave de Gemini', 'aria-label': 'Clave de Gemini',
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false'
    });
    const connect = () => {
      if (!keyInput.value.trim()) { keyInput.focus(); return; }
      connectBrain(keyInput.value);
    };
    keyInput.addEventListener('keydown', e => { if (e.key === 'Enter') connect(); });
    body.append(keyInput);
    body.append(el('button', { class: 'btn-primary', disabled: testing ? '' : null, onClick: connect },
      testing ? 'Probando la clave…' : 'Guardar y probar'));
  }

  body.append(el('div', { class: 'empty-hint', style: 'font-size:13.5px' },
    'Privacidad: sin clave, nada sale de tu teléfono. Con clave, lo que le escribes a Nana, los nombres de tu despensa y las fotos que mandes viajan a Google para poder responderte; en el plan gratuito Google puede usarlos para mejorar sus productos. La clave se guarda solo en este dispositivo y no entra en el respaldo.'));

  /* ---- Mis datos ---- */
  body.append(sectionTitle('Mis datos'));
  body.append(el('div', { class: 'empty-hint' },
    `Todo vive solo en este dispositivo: ${state.pantry.length} cosas en la despensa y ${state.shop.length} en la lista.`));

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

  /* ---- Versión ---- */
  // Sirve para saber si el celular ya tiene lo último que se publicó.
  body.append(sectionTitle('Versión de la app'));
  body.append(el('div', { class: 'empty-hint' }, `Versión del ${BUILD_STAMP} — se actualiza sola al abrirla con internet.`));
  body.append(el('button', { class: 'btn-secondary', style: 'background:var(--paper)', onClick: lookForUpdate }, 'Buscar versión nueva'));

  screen.append(body);
  return screen;
}

function sectionTitle(text) {
  return el('div', {
    style: 'font-family:var(--font-nana);font-size:16px;font-weight:700;color:var(--ink-soft);margin-top:6px'
  }, text);
}
