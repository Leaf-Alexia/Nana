// CONFIGURACIÓN DEL CEREBRO CONECTADO (paso 3b, decisión cerrada #11).
// Todos los números y nombres que podrían cambiar viven aquí, no regados
// en la lógica (regla dura del TDD).

export const LLM_CONFIG = {
  // Proveedor activo. Hoy solo existe 'gemini'; la capa adaptadora
  // (src/llm/provider.js) permite sumar otros sin tocar las pantallas.
  provider: 'gemini',

  // Modelo de Gemini. Se usa el alias «latest» a propósito: Google retira
  // modelos viejos cada pocos meses y un nombre fijo dejaría de funcionar
  // sin aviso. Si algún día falla, aquí se cambia por un nombre concreto
  // (verificado en la documentación el 2026-11-29: gemini-3.8-flash).
  model: 'gemini-flash-latest',

  // Dirección del servicio (API de Gemini para desarrolladores).
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',

  // Si Google no contesta en este tiempo, Nana deja de esperar y usa su
  // cerebro integrado.
  timeoutMs: 30000,

  // Las fotos se achican antes de mandarse: una foto de celular pesa
  // varios MB y para leer una lista basta con este tamaño.
  imageMaxSide: 1280,
  imageQuality: 0.8,

  // Topes de seguridad para lo que regresa el modelo.
  maxItems: 40,          // cosas en una compra o lista
  maxRecipes: 3,         // recetas por petición de ideas
  maxSteps: 10,          // pasos por receta
  maxChatChars: 700,     // largo de una respuesta del chat
  chatHistory: 8         // mensajes anteriores que se mandan como contexto
};

// Cuántas recetas inventadas por Gemini se recuerdan en el dispositivo.
export const LLM_RECIPE_CACHE = 20;
