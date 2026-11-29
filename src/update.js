// ACTUALIZACIÓN DE LA APP INSTALADA (2026-11-29).
//
// El problema que resuelve: una app instalada (PWA) guarda una copia de sí
// misma para abrir sin internet. Cuando se publica una versión nueva, el
// celular la descarga en segundo plano, pero la pantalla que ya estaba
// abierta sigue siendo la vieja — y en Android «salir» de la app casi nunca
// la cierra de verdad, así que la versión vieja podía quedarse días.
//
// Cómo lo resuelve:
//   1. Cada vez que la app vuelve al frente, pregunta si hay versión nueva.
//   2. Cuando la versión nueva toma el control, la app se recarga sola…
//   3. …salvo que estés a media captura: entonces solo avisa, para no
//      borrarte lo que llevas escrito.
//
// (El «service worker» es el programita del navegador que guarda esa copia.)

// Marca de la versión: fecha y hora en que se construyó. La pone Vite al
// construir (ver vite.config.js) y se muestra en Ajustes.
export const BUILD_STAMP = typeof __BUILD_STAMP__ === 'string' ? __BUILD_STAMP__ : 'desarrollo';

// Empieza a vigilar. `onNewVersion` se llama cuando ya hay versión nueva lista.
export function watchForUpdates(onNewVersion) {
  if (!('serviceWorker' in navigator)) return;

  // Si al abrir no había copia guardada, es la primera instalación: el
  // «cambio de control» que viene no es una actualización y no se recarga.
  const hadController = !!navigator.serviceWorker.controller;
  let notified = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || notified) return;
    notified = true;
    onNewVersion();
  });

  // Al volver al frente (cambiar de app y regresar), buscar versión nueva.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate();
  });
}

// Pregunta al servidor si hay versión nueva.
// Regresa 'updating' (encontró una y se está instalando), 'current' (ya es
// la más reciente) o 'none' (no se pudo preguntar: sin internet o sin copia).
export async function checkForUpdate() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (!registration) return 'none';
    await registration.update();
    return registration.installing || registration.waiting ? 'updating' : 'current';
  } catch {
    return 'none';
  }
}
