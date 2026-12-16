'use strict';
(function (root) {
  const stop = new Set('a an and are as at be can could did do does for from has have how i in is it me my of on please say show that the this to was were what when where which who why will with would you your about tell document file screenshot screen snip text page according much our here'.split(' '));
  function terms(text) {
    const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    return new Set(words.filter(w => !stop.has(w)).map(w => w.length > 4 ? w.replace(/s$/, '') : w));
  }
  function build(source, kind) {
    const passages = [];
    let section = '';
    const frequency = new Map();
    for (const [i, raw] of source.split(/\r?\n/).entries()) {
      const line = raw.trim();
      if (!line) continue;
      if (kind !== 'snip' && /^(?:#{1,6} |\[Page \d+\]$|sheet\d+$)/i.test(line)) {
        section = line.replace(/^#+\s*/, '').slice(0, 72);
      }
      for (let j = 0; j < line.length; j += 340) {
        const text = line.slice(j, j + 400);
        const label = kind === 'edited' ? 'Edited text' : kind === 'snip' ? 'Screenshot' : section || 'Document';
        const words = terms(text);
        for (const w of words) frequency.set(w, (frequency.get(w) || 0) + 1);
        passages.push({ text, words, section, citation: `${label} · line ${i+1}` });
        if (j + 400 >= line.length) break;
      }
    }
    function answer(question) {
      const keys = [...terms(question)];
      const matches = [];
      const overview = /^(summari[sz]e|read|transcribe|overview|what (does (this|it) say|is (visible|shown)))/i.test(question);
      for (const p of passages) {
        let score = 0;
        const heading = terms(p.section);
        let hits = 0;
        for (const k of keys) {
          if (p.words.has(k) || heading.has(k)) {
            hits++;
            score += p.words.has(k) ? 1 + Math.log(passages.length / frequency.get(k)) : 0.7;
          }
        }
        if (overview || (hits && hits >= Math.ceil(keys.length * 0.65))) matches.push({ ...p, score });
      }
      if (!matches.length) return 'I couldn’t verify that from the attached text. Try a specific term from the source.';
      return matches.sort((a,b) => b.score - a.score).slice(0, 3)
        .map(p => `“${p.text}”\n${p.citation}`).join('\n\n');
    }
    return { answer, count: passages.length };
  }
  if (typeof module !== 'undefined') module.exports = { build };
  else root.nyxIndex = { build };
})(globalThis);
