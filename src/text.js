// AYUDANTES DE TEXTO compartidos por el cerebro local y las categorías.
// Sirven para comparar lo que escribe el usuario («Jitomates», «jitomate»,
// «JITOMATE») como si fuera lo mismo.

// Minúsculas, sin acentos y sin signos: «Plátanos, » → «platanos».
// Ojo: la ñ también se vuelve n («piña» → «pina»); como TODO se compara
// ya normalizado, no causa problemas.
export function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ¿Dos palabras son la misma salvo el plural? («taco» / «tacos», «limon» / «limones»)
export function sameWord(a, b) {
  return a === b || a + 's' === b || b + 's' === a || a + 'es' === b || b + 'es' === a;
}

// ¿La frase `key` aparece dentro de `text` como palabras completas?
// «sal» NO está en «salchichas» ni en «ensalada»; «chile» SÍ está en «chiles serranos».
// Ambos textos deben venir ya normalizados.
export function containsPhrase(text, key) {
  const words = text.split(' ');
  const keyWords = key.split(' ');
  for (let i = 0; i + keyWords.length <= words.length; i++) {
    if (keyWords.every((kw, j) => sameWord(words[i + j], kw))) return true;
  }
  return false;
}

// ¿Dos nombres de producto son el mismo? («Jitomates» = «jitomate»,
// pero «queso oaxaca» ≠ «queso panela»).
export function sameName(a, b) {
  const x = normalize(a).split(' ');
  const y = normalize(b).split(' ');
  return x.length === y.length && x.every((w, i) => sameWord(w, y[i]));
}

// Primera letra en mayúscula, para mostrar bonito.
export function capitalize(text) {
  const t = String(text).trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Lista en español: ['a'] → «a»; ['a','b'] → «a y b»; ['a','b','c'] → «a, b y c».
export function listText(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}
