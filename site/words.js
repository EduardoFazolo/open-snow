// How a name is compared: without accents, capitals and signs, and with numbers and saints in one spelling. The search (find.js) and the tool that makes its list (tools/world/index.mjs) share it.
const NUMBER = { deux: '2', two: '2', zwei: '2', due: '2', trois: '3', three: '3', drei: '3', tre: '3', tres: '3', quatre: '4', four: '4', vier: '4', quattro: '4', saint: 'st', sankt: 'st', sainte: 'ste', mount: 'mt', mont: 'mt', monte: 'mt' },
  SPECIAL = { ß: 'ss', ø: 'o', æ: 'ae', œ: 'oe', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };
/** "Les Trois Vallées" → "les 3 vallees" */
export const plain = s => words(s).join(' ');
export function words(s) {
  const flat = s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[ßøæœłđðþı]/g, c => SPECIAL[c]).replace(/['’`´]/g, ' '); // prettier-ignore
  return (flat.match(/[\p{L}\p{N}]+/gu) ?? []).map(w => NUMBER[w] ?? w);
}
