// Transforme tools/paires.txt en js/paires.js et ajoute les images AniList.
// Usage : node tools/generer.mjs
import fs from 'node:fs';
const dir = new URL('.', import.meta.url);
const cacheFile = new URL('images.json', dir);
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile)) : {};
const pairs = []; let cat;
for (const l of fs.readFileSync(new URL('paires.txt', dir), 'utf8').split('\n')) {
  if (!l.trim() || l[0] === '#') continue;
  if (l[0] === '[') { cat = l.slice(1, -1); continue; }
  const [niv, ...m] = l.split(/\s;\s/);
  const mots = m.map(x => { const [n, b = '', c = ''] = x.split('|').map(s => s.trim());
    return cat === 'titre' ? { n, s: '', alt: [...b.split(','), c].filter(Boolean), q: c || n } : { n, s: b, alt: [c].filter(Boolean), q: c || n }; });
  if (mots.length !== 2) throw Error('Ligne invalide : ' + l);
  pairs.push({ cat, niv: +niv, mots });
}
const need = new Map();
for (const p of pairs) if (p.cat !== 'univers') for (const m of p.mots) { m.k = `${p.cat}|${m.q}|${m.s}`; if (!cache[m.k]) need.set(m.k, { ...m, cat: p.cat }); }
const todo = [...need.values()];
for (let i = 0; i < todo.length; i += 6) {
  const part = todo.slice(i, i + 6);
  const query = '{' + part.map((m, j) => m.cat === 'titre'
    ? `r${j}:Page(perPage:1){media(search:${JSON.stringify(m.q)},type:ANIME,sort:[SEARCH_MATCH,POPULARITY_DESC]){title{romaji english} coverImage{large}}}`
    : `r${j}:Page(perPage:6){characters(search:${JSON.stringify(m.q)},sort:[FAVOURITES_DESC]){name{full} image{large} media(perPage:2,sort:POPULARITY_DESC){nodes{title{romaji english}}}}}`).join(' ') + '}';
  const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  if (r.status === 429) { await new Promise(f => setTimeout(f, 61000)); i -= 6; continue; }
  const d = await r.json(); if (!d.data) throw Error(JSON.stringify(d));
  part.forEach((m, j) => { const x = d.data[`r${j}`]; const c = (x.media || x.characters)[0];
    if (!c) return console.log('INTROUVABLE', m.k);
    cache[m.k] = { img: (c.image || c.coverImage).large, trouve: c.title ? c.title.romaji : `${c.name.full} / ${c.media.nodes.map(n => n.title.romaji).join(', ')}` }; });
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1));
  await new Promise(f => setTimeout(f, 2200));
}
const out = pairs.map(p => ({ c: p.cat, l: p.niv, w: p.mots.map(m => ({ n: m.n, ...(m.s && { s: m.s }), ...(m.alt.length && { alt: m.alt }), ...(cache[m.k] && { img: cache[m.k].img, ...(cache[m.k].h && { h: cache[m.k].h }) }) })) }));
fs.writeFileSync(new URL('../js/paires.js', dir), '// Fichier généré par tools/generer.mjs : modifier tools/paires.txt\nexport default [\n' + out.map(o => JSON.stringify(o)).join(',\n') + '\n];\n');
console.log(out.length, 'paires', Object.keys(cache).length, 'images');
for (const [k, v] of Object.entries(cache)) console.log(k, '=>', v.trouve);
