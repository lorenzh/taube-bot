// SQLite's unicode61 folds accents but does not expand German keyboard spellings.
const common = new Set(
  `
aber auch bitte bist dann dass dein deine der den dem des die das eine einen einem einer eines
ein er es für gibt habe haben hat hier ich ist kann kannst könnte könntest lautet man mein meine mir
mich mit nach noch oder sind sich soll und von war was welche welcher welches welchen wem wer wie wir
wo wird würde wurde zum zur über zu auf aus bei als nicht doch dieser dieses diese diesen
and are can could did does for from have how my please should that the this was were what when where
which who why will with would you your tell show give find
`
    .trim()
    .split(/\s+/u),
);
function informative(word: string) {
  return word.length >= 3 && !common.has(word);
}
function options(word: string, prefix: boolean) {
  const expanded = word
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss');
  const folded = word
    .replaceAll('ae', 'ä')
    .replaceAll('oe', 'ö')
    .replaceAll('ue', 'ü')
    .replaceAll('ss', 'ß');
  const forms = new Set([word, expanded, folded]);
  return '(' + Array.from(forms, (w) => '"' + w + '"' + (prefix ? '*' : '')).join(' OR ') + ')';
}
export function searchTerms(query: string, automatic = false) {
  const tokens =
    query
      .slice(0, 1024)
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  const unique = [...new Set(tokens)];
  const words = (automatic ? unique.filter(informative) : unique).slice(0, 32);
  const join = automatic ? ' OR ' : ' AND ';
  const terms = words.map((w) => options(w, w.length >= (automatic ? 5 : 3) && /\p{L}/u.test(w)));
  return { terms, query: terms.join(join), exact: words.map((w) => options(w, false)).join(join) };
}
