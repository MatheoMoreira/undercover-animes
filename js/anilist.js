// Recherche de personnages et choix d'un binôme cohérent, à partir d'AniList.
async function demander(query, variables) {
  const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(12000) });
  if (r.status === 429) throw Error('occupe');
  const d = await r.json(); if (!d.data) throw Error('indisponible');
  return d.data;
}
const plat = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ou\b/g, 'o').replace(/uu/g, 'u');
const titre = m => m?.title.english || m?.title.romaji || '';

export async function chercher(q) {
  const d = await demander('query($q:String){Page(perPage:25){characters(search:$q,sort:[SEARCH_MATCH]){id name{full alternative} image{medium large} favourites media(perPage:1,sort:[POPULARITY_DESC]){nodes{title{romaji english}}}}}}', { q });
  const mots = plat(q).split(/\s+/).filter(Boolean);
  const note = c => { const n = plat(c.name.full).split(/\s+/); return mots.filter(m => n.includes(m)).length * 2 + mots.filter(m => n.some(x => x.startsWith(m))).length; };
  return d.Page.characters.filter(c => c.media.nodes.length).map(c => ({ id: c.id, n: c.name.full, s: titre(c.media.nodes[0]), img: c.image.medium, grand: c.image.large, alt: c.name.alternative.filter(Boolean).slice(0, 6), p: note(c), f: c.favourites }))
    .sort((a, b) => b.p - a.p || b.f - a.f).slice(0, 8);
}

const PERSO = 'id name{full alternative} image{large} gender age favourites description';
const REQUETE = `query($id:Int){Character(id:$id){${PERSO} media(perPage:1,sort:[POPULARITY_DESC]){edges{characterRole node{id title{romaji english}
  characters(perPage:25,sort:[FAVOURITES_DESC]){edges{role node{${PERSO}}}}
  recommendations(perPage:5,sort:[RATING_DESC]){nodes{mediaRecommendation{id title{romaji english} characters(perPage:8,sort:[FAVOURITES_DESC]){edges{role node{${PERSO}}}}}}}}}}}}`;
const VIDES = new Set('that this with from have been they their them then than when where which while after before into also other only very being were will would could does about over more most such because during himself herself himself known name first later series character anime manga spoiler height birthday years'.split(' '));
const traits = t => new Set(plat((t || '').replace(/~![\s\S]*?!~/g, ' ').replace(/<[^>]+>|\([^)]*\)|https?:\S+/g, ' ')).match(/[a-z]{4,}/g)?.filter(m => !VIDES.has(m)) || []);
const age = a => +(String(a || '').match(/\d+/) || [])[0] || 0;

// Même genre, même importance, popularité et description proches ; dans la même œuvre ou une œuvre voisine.
export async function candidats(id) {
  const { Character: x } = await demander(REQUETE, { id });
  const lien = x?.media.edges[0]; if (!lien) throw Error('inconnu');
  const pool = new Map(), mettre = (m, meme) => m?.characters.edges.forEach(e => { if (e.node.id !== id && !pool.has(e.node.id)) pool.set(e.node.id, { ...e.node, role: e.role, meme, s: titre(m) }); });
  mettre(lien.node, true); lien.node.recommendations.nodes.forEach(r => mettre(r.mediaRecommendation, false));
  const famille = new Set(plat(x.name.full).split(/\s+/)), tx = traits(x.description), freq = {}, tous = [...pool.values()];
  tous.forEach(c => { c.t = traits(c.description); c.t.forEach(m => { freq[m] = (freq[m] || 0) + 1; }); });
  for (const c of tous) {
    let n = 0, somme = 0;
    for (const m of c.t) if (tx.has(m) && !famille.has(m)) somme += Math.log((tous.length + 1) / freq[m]);
    n += Math.min(3, somme / Math.sqrt(40 + c.t.size) * 1.6);
    n += c.gender === x.gender ? 3 : c.gender && x.gender ? -3 : 0;
    n += c.role === lien.characterRole ? 1.5 : 0;
    n += c.meme ? 1.2 : 0;
    n -= Math.min(2.5, Math.abs(Math.log((c.favourites + 20) / (x.favourites + 20))) * .8);
    const a = age(c.age), b = age(x.age); if (a && b) n += Math.abs(a - b) <= 3 ? .8 : Math.abs(a - b) > 15 ? -.8 : 0;
    c.note = n;
  }
  const mot = (c, s) => ({ id: c.id, n: c.name.full, s, img: c.image.large, alt: c.name.alternative.filter(Boolean).slice(0, 6) });
  return { mot: mot(x, titre(lien.node)), choix: tous.sort((a, b) => b.note - a.note).slice(0, 6).map(c => ({ note: c.note, ...mot(c, c.s) })) };
}

// Un des trois meilleurs, au hasard : celui qui propose ne peut pas deviner à coup sûr.
export async function former(id) {
  const { mot, choix } = await candidats(id);
  const bons = choix.slice(0, 3).filter(c => c.note > choix[0].note - 2.5);
  if (!bons.length) throw Error('inconnu');
  const { note, ...autre } = bons[Math.floor(Math.random() * bons.length)];
  return [mot, autre];
}
