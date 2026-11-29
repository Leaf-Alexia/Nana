// BÁSICOS DE LA CASA: lo que casi siempre hace falta comprar.
//
// De dónde sale: primero lo que pidió el usuario (arroz, frijol, tortillas,
// chile, jitomate, cebolla — 2026-11-29) y después el resto de la canasta
// básica PACIC de Profeco (24 productos, la misma fuente de recipes.js).
//
// Para qué sirve: son los botones de «un toque» en la lista de compras y en
// «Añadir a la despensa», para no tener que escribir lo de siempre.
// El orden importa: los primeros son los que se muestran sin abrir «más».
// La categoría va escrita aquí (no se adivina) para que nunca falle el color.

export const BASICS = [
  // --- Los de diario (pedidos por el usuario) ---
  { name: 'Arroz', category: 'staples' },
  { name: 'Frijol', category: 'staples' },
  { name: 'Tortillas', category: 'staples' },
  { name: 'Jitomate', category: 'vegetables' },
  { name: 'Cebolla', category: 'vegetables' },
  { name: 'Chile', category: 'vegetables' },
  { name: 'Huevo', category: 'proteins' },
  { name: 'Aceite', category: 'staples' },
  // --- Resto de la canasta básica (Profeco) ---
  { name: 'Pollo', category: 'proteins' },
  { name: 'Leche', category: 'dairy' },
  { name: 'Pan de caja', category: 'staples' },
  { name: 'Papa', category: 'vegetables' },
  { name: 'Zanahoria', category: 'vegetables' },
  { name: 'Limón', category: 'fruits' },
  { name: 'Azúcar', category: 'staples' },
  { name: 'Pasta para sopa', category: 'staples' },
  { name: 'Atún', category: 'proteins' },
  { name: 'Sardina', category: 'proteins' },
  { name: 'Carne molida', category: 'proteins' },
  { name: 'Bistec', category: 'proteins' },
  { name: 'Chuleta de cerdo', category: 'proteins' },
  { name: 'Manzana', category: 'fruits' },
  { name: 'Naranja', category: 'fruits' },
  { name: 'Sal', category: 'spices' },
  { name: 'Jabón de trastes', category: 'household' },
  { name: 'Papel higiénico', category: 'household' }
];

// Cuántos básicos se ven antes de tocar «más básicos».
export const BASICS_VISIBLE = 8;
