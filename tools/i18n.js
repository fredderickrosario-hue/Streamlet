// Builds i18n/fr.json and i18n/es.json from i18n/src/*.txt (run by build.js).
// Each line: English ||| Français ||| Español. A "~" at the end means "followed by something" (a prefix: "Removed~" matches
// "Removed Torrentio"). patterns.txt: a regular expression ||| French ||| Spanish, with $1, $2 for the parts in brackets.
const fs = require('fs'), path = require('path');
module.exports = function buildI18n(root){
  const dir = path.join(root, 'i18n', 'src'); if (!fs.existsSync(dir)) return;
  const out = {fr:{t:{}, x:[], p:[]}, es:{t:{}, x:[], p:[]}};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.txt')).sort()) {
    const pat = f === 'patterns.txt';
    for (const raw of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      if (!raw.trim()) continue;
      const parts = raw.split(' ||| ').map(x => x.replace(/\\n/g, '\n'));
      if (parts.length !== 3) { console.warn('i18n: skipped a line in ' + f + ': ' + raw.slice(0, 60)); continue; }
      const [en, fr, es] = parts;
      for (const [lang, tr] of [['fr', fr], ['es', es]]) {
        if (pat) out[lang].p.push([en, tr]);
        else if (en.endsWith('~')) out[lang].x.push([en.slice(0, -1) + ' ', tr.endsWith('~') ? tr.slice(0, -1) + ' ' : tr]);
        else out[lang].t[en] = tr;
      }
    }
  }
  for (const lang of Object.keys(out)) { out[lang].x.sort((a, b) => b[0].length - a[0].length); fs.writeFileSync(path.join(root, 'i18n', lang + '.json'), JSON.stringify(out[lang])); }
};
