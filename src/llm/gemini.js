// ADAPTADOR DE GEMINI (paso 3b): la única pieza que sabe hablar con Google.
// Recibe texto (y a veces una imagen) y regresa el texto que contestó el
// modelo. No sabe nada de despensas ni recetas: eso es de provider.js.
//
// Notas de diseño (verificadas en la documentación el 2026-11-29):
//   · La clave viaja en un encabezado (x-goog-api-key), nunca en la dirección.
//   · No se mandan temperature / top_p: los modelos nuevos los ignoran y
//     Google avisó que más adelante los rechazará.
//   · No se usa el modo «JSON forzado» del API: su nombre cambió entre
//     versiones. En su lugar el prompt pide JSON y provider.js lo valida.
import { LLM_CONFIG } from '../data/config.js';

// Error con un `kind` que las pantallas traducen a un mensaje amable.
//   key      — la clave no sirve o no tiene permiso
//   quota    — se acabó el límite gratuito (por minuto o por día)
//   model    — el modelo configurado ya no existe
//   busy     — el servicio está saturado
//   network  — no hay internet o el navegador no pudo llegar a Google
//   blocked  — Google no quiso contestar eso
//   empty    — contestó vacío
//   bad      — contestó algo que no se pudo usar (lo marca provider.js)
export class LlmError extends Error {
  constructor(kind, detail = '') {
    super(`${kind}: ${detail}`);
    this.kind = kind;
    this.detail = detail;
  }
}

function kindFromStatus(status, message) {
  if (status === 401 || status === 403) return 'key';
  // Las claves inválidas a veces llegan como 400 con este texto
  if (status === 400 && /api key/i.test(message)) return 'key';
  if (status === 429) return 'quota';
  if (status === 404) return 'model';
  if (status >= 500) return 'busy';
  return 'bad';
}

// Hace una petición a Gemini.
//   key:     clave del usuario
//   system:  instrucciones generales (quién es Nana)
//   turns:   conversación: [{ role: 'user'|'model', text, image? }]
//            image = { mimeType, data } con la foto en base64
// Regresa el texto de la respuesta.
export async function generate({ key, system, turns }) {
  const body = {
    contents: turns.map(t => ({
      role: t.role,
      parts: [
        ...(t.image ? [{ inlineData: { mimeType: t.image.mimeType, data: t.image.data } }] : []),
        { text: t.text }
      ]
    }))
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  // Si Google tarda demasiado, se corta la espera
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LLM_CONFIG.timeoutMs);

  let response;
  try {
    response = await fetch(`${LLM_CONFIG.endpoint}/${LLM_CONFIG.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (err) {
    throw new LlmError('network', err?.name === 'AbortError' ? 'tardó demasiado' : 'sin conexión');
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try { data = await response.json(); } catch { /* respuesta sin JSON */ }

  if (!response.ok) {
    const message = String(data?.error?.message || `HTTP ${response.status}`);
    throw new LlmError(kindFromStatus(response.status, message), message.slice(0, 200));
  }

  if (data?.promptFeedback?.blockReason) throw new LlmError('blocked', data.promptFeedback.blockReason);

  const parts = data?.candidates?.[0]?.content?.parts;
  // Se juntan los trozos de texto; los marcados `thought` son el borrador
  // interno del modelo y no forman parte de la respuesta.
  const text = Array.isArray(parts)
    ? parts.filter(p => p && !p.thought).map(p => p.text || '').join('').trim()
    : '';
  if (!text) throw new LlmError('empty', String(data?.candidates?.[0]?.finishReason || ''));
  return text;
}
