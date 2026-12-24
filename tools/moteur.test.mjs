import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../js/moteur.js';
const P = [{ c: 'perso', l: 1, w: [{ n: 'Naruto', alt: ['Naruto Uzumaki'] }, { n: 'Boruto' }] }, { c: 'titre', l: 1, w: [{ n: 'Death Note' }, { n: 'Code Geass' }] }, { c: 'univers', l: 2, w: [{ n: 'Stand' }, { n: 'Alter' }] }];
const partie = (n, r) => { const S = M.nouvelEtat('TEST'); for (let i = 0; i < n; i++) M.ajouter(S, { jeton: 't' + i, nom: 'J' + i }); if (r) Object.assign(S.reglages, { auto: false }, r); M.agir(S, 1, { t: 'lancer' }, true, P); return S; };
const cartes = S => M.vivants(S).forEach(j => M.agir(S, j.pid, { t: 'vu' }));
const depart = S => { assert.equal(S.phase, 'roue'); M.agir(S, null, { t: 'depart' }, true); };
const indices = (S, garder) => { while (S.phase === 'indices') M.agir(S, M.orateur(S), { t: 'indice', tour: S.tour }); if (S.phase === 'debat' && !garder) M.agir(S, 1, { t: 'forcer' }, true); };
const eliminer = (S, c) => M.vivants(S).forEach(j => M.agir(S, j.pid, { t: 'vote', pour: j.pid === c ? M.vivants(S).find(x => x.pid !== c).pid : c }));

test('parties aléatoires : toujours une fin, jamais de fuite', () => {
  for (let k = 0; k < 1200; k++) {
    const n = 3 + k % 14, S = partie(n, k % 2 ? { uc: k % 4, mw: k % 3 } : null); let g = 0; S.reglages.unVote = k % 5 === 0; S.reglages.tours = 1 + k % 3;
    while (S.phase !== 'fin') {
      assert.ok(g++ < 500, 'partie sans fin');
      for (const j of S.joueurs) {
        const v = JSON.stringify(M.vue(S, j.pid));
        assert.ok(!v.includes('jeton') && !v.includes('"t0"'));
        const autre = j.role === 'civil' ? 'undercover' : 'civil';
        assert.ok(!v.includes(`"${S.paire[autre].n}"`), 'mot adverse visible');
        for (const x of M.vue(S, j.pid).joueurs) if (S.joueurs.find(y => y.pid === x.pid).vivant) assert.equal(x.role, null);
      }
      if (S.phase === 'cartes') cartes(S);
      else if (S.phase === 'roue') { const avant = S.roue.pid; assert.equal(S.file[0], avant); assert.notEqual(S.joueurs.find(j => j.pid === avant).role, 'blanc'); assert.equal(new Set(S.file).size, M.vivants(S).length); depart(S); }
      else if (S.phase === 'indices') { assert.notEqual(S.joueurs.find(j => j.pid === S.file[0]).role, 'blanc'); indices(S); }
      else if (S.phase === 'debat') M.agir(S, null, { t: 'forcer' }, true);
      else if (S.phase === 'vote') { const c = S.candidats || M.vivants(S).map(j => j.pid);
        for (const j of M.vivants(S)) { if (S.phase !== 'vote') break; const o = (S.candidats || c).filter(p => p !== j.pid); if (o.length) M.agir(S, j.pid, { t: 'vote', pour: o[Math.random() * o.length | 0] }); }
      } else if (S.phase === 'sortie') { if (S.sortie.role === 'blanc') M.agir(S, S.sortie.pid, { t: 'deviner', mot: 'zzz' }); M.agir(S, 1, { t: 'continuer' }, true); }
    }
  }
});
test('civils gagnent quand l’undercover sort', () => {
  const S = partie(4); cartes(S); depart(S); indices(S); const u = S.joueurs.find(j => j.role === 'undercover');
  eliminer(S, u.pid); assert.equal(S.sortie.pid, u.pid); M.agir(S, 1, { t: 'continuer' }, true);
  assert.equal(S.gagnant, 'civil'); assert.deepEqual(S.joueurs.map(j => j.score).sort((a, b) => a - b), [0, 2, 2, 2]);
});
test('égalité : second vote limité, puis personne ne sort', () => {
  const S = partie(4); cartes(S); depart(S); indices(S);
  const v = () => [[1, 2], [2, 1], [3, 1], [4, 2]].forEach(([d, p]) => M.agir(S, d, { t: 'vote', pour: p }));
  v(); assert.deepEqual(S.candidats, [1, 2]); M.agir(S, 3, { t: 'vote', pour: 4 }); assert.equal(S.votes[3], undefined);
  v(); assert.equal(S.phase, 'sortie'); assert.equal(S.sortie.pid, null); assert.equal(M.vivants(S).length, 4);
});
test('Mr. White devine et gagne seul', () => {
  const S = partie(5, { uc: 1, mw: 1 }); cartes(S); depart(S); indices(S); const b = S.joueurs.find(j => j.role === 'blanc');
  eliminer(S, b.pid); M.agir(S, 1, { t: 'continuer' }, true); assert.equal(S.phase, 'sortie', 'doit attendre son essai');
  M.agir(S, b.pid, { t: 'deviner', mot: S.paire.civil.n.toUpperCase() }); assert.equal(S.gagnant, 'blanc'); assert.equal(b.score, M.POINTS.blanc);
  assert.equal(S.joueurs.reduce((s, j) => s + j.score, 0), M.POINTS.blanc);
});
test('comparaison des mots', () => {
  const [n, b] = P[0].w; assert.ok(M.bonMot('narutó', n, b)); assert.ok(M.bonMot('Narutoo', n, b)); assert.ok(!M.bonMot('Boruto', n, b)); assert.ok(!M.bonMot('', n, b)); assert.ok(M.bonMot('deathnote', { n: 'Death Note' }));
});
test('double appui et non-chef', () => {
  const S = partie(4); M.agir(S, 2, { t: 'forcer' }, false); assert.equal(S.phase, 'cartes'); cartes(S); depart(S); const p = S.file[0];
  M.agir(S, p, { t: 'indice', tour: 0 }, true); M.agir(S, p, { t: 'indice', tour: 0 }, true); assert.equal(S.tour, 1);
});
test('départs en cours de partie, à chaque phase', () => {
  for (let k = 0; k < 800; k++) { const S = partie(6); if (k % 4) cartes(S); if (k % 8 > 3 && k % 4) depart(S); if (k % 4 > 1) { if (S.phase === 'roue') depart(S); indices(S); } if (k % 4 === 3) M.agir(S, 1, { t: 'vote', pour: 2 });
    while (S.joueurs.length > 1) { M.retirer(S, S.joueurs[Math.random() * S.joueurs.length | 0].pid); if (S.phase === 'indices') assert.ok(S.joueurs.some(j => j.pid === M.orateur(S))); S.joueurs.forEach(j => M.vue(S, j.pid)); }
    assert.equal(S.phase, 'fin'); }
});
test('pas de répétition de paire et noms en double', () => {
  const S = partie(3, { uc: 1 }); const a = S.utilisees[0]; S.phase = 'fin'; M.agir(S, 1, { t: 'lancer' }, true, P); assert.notEqual(S.utilisees[1], a);
  assert.equal(M.ajouter(S, { nom: 'j0' }).nom, 'j0 2');
});
test('la roue change de personne et les ajouts sont tirés', () => {
  const S = partie(4); S.reglages.unVote = false; cartes(S); const p = S.roue.pid; depart(S); indices(S);
  [[1, 2], [2, 1], [3, 1], [4, 2]].forEach(([d, x]) => M.agir(S, d, { t: 'vote', pour: x })); [[1, 2], [2, 1], [3, 1], [4, 2]].forEach(([d, x]) => M.agir(S, d, { t: 'vote', pour: x }));
  M.agir(S, 1, { t: 'continuer' }, true); assert.notEqual(S.roue.pid, p);
  const A = [...P, { c: 'ajout', l: 1, w: [{ n: 'X' }, { n: 'Y' }] }]; let vus = 0;
  for (let i = 0; i < 400; i++) { const T = M.nouvelEtat('A'); if (['X', 'Y'].includes(M.choisirPaire(T, A).civil.n)) vus++; } assert.ok(vus > 200, String(vus));
  const V = M.nouvelEtat('B'); V.reglages.cats = ['ajout']; assert.equal(M.choisirPaire(V, P), null);
});
test('maître du jeu : ne joue pas, voit tout, choisit la paire', () => {
  const S = M.nouvelEtat('M'); for (let i = 0; i < 4; i++) M.ajouter(S, { nom: 'J' + i });
  M.agir(S, 2, { t: 'mj', actif: true }); M.agir(S, 3, { t: 'mj', actif: true }); assert.equal(S.mj, 2);
  M.agir(S, 1, { t: 'lancer' }, true, P); assert.equal(S.phase, 'salon', 'il faut choisir les mots');
  const paire = { civil: { n: 'Luffy Monkey', alt: ['Luffy', 'Monkey'] }, undercover: { n: 'Garp Monkey', alt: ['Garp', 'Monkey'] } };
  M.agir(S, 3, { t: 'paire', paire }); assert.equal(S.mjPaire, null); M.agir(S, 2, { t: 'paire', paire });
  assert.ok(!JSON.stringify(M.vue(S, 3)).includes('Luffy'));
  M.agir(S, 1, { t: 'lancer' }, true, P); assert.equal(S.phase, 'cartes'); assert.equal(M.vivants(S).length, 3);
  const v = M.vue(S, 2); assert.equal(v.carte, null); assert.equal(v.paire.civil.n, 'Luffy Monkey'); assert.ok(v.joueurs.filter(j => j.role).length === 3);
  assert.equal(M.vue(S, 1).paire, null); M.agir(S, 1, { t: 'vote', pour: 2 }); 
  assert.ok(M.bonMot('luffy', paire.civil, paire.undercover)); assert.ok(!M.bonMot('monkey', paire.civil, paire.undercover));
  M.retirer(S, 2); assert.equal(S.mj, null); cartes(S); depart(S); indices(S); assert.equal(S.phase, 'vote');
});
test('personnages désactivés', () => { const S = M.nouvelEtat('E'); S.reglages.exclus = ['Boruto/']; assert.deepEqual(M.pairesPossibles(S, P).map(p => p.w[0].n), ['Death Note']); });
test('deux tours d’indices puis vote', () => { const S = partie(4); cartes(S); depart(S); const vus = []; while (S.phase === 'indices') { vus.push(M.orateur(S)); M.agir(S, M.orateur(S), { t: 'indice', tour: S.tour }); } assert.deepEqual(vus, [...S.file, ...S.file]); assert.equal(S.phase, 'debat'); S.joueurs.forEach(j => M.agir(S, j.pid, { t: 'pret' })); assert.equal(S.phase, 'vote'); });
test('un départ au second tour garde le bon orateur', () => { const S = partie(6); cartes(S); depart(S); for (let i = 0; i < 8; i++) M.agir(S, M.orateur(S), { t: 'indice', tour: S.tour }); const suivant = M.orateur(S); M.retirer(S, S.file[0]); if (S.phase === 'indices') { assert.equal(M.orateur(S), suivant); assert.equal(Math.floor(S.tour / S.file.length), 1); } });
test('un seul vote termine la partie', () => {
  for (const bon of [true, false]) { const S = partie(5, { uc: 1, mw: 1 }); cartes(S); depart(S); indices(S); const c = S.joueurs.find(j => j.role === (bon ? 'undercover' : 'civil')); eliminer(S, c.pid); M.agir(S, 1, { t: 'continuer' }, true);
    assert.equal(S.phase, 'fin'); assert.equal(S.gagnant, bon ? 'civil' : 'imposteurs'); assert.equal(S.joueurs.reduce((s, j) => s + j.score, 0), bon ? 6 : 9); }
});
test('minuteurs : indices puis débat', () => {
  const S = partie(4); cartes(S); depart(S); M.agir(S, null, { t: 'temps' }, true); assert.equal(S.tour, 0, 'pas avant l’heure');
  S.echeance = Date.now() - 1; M.agir(S, 2, { t: 'temps' }, false); assert.equal(S.tour, 0); M.agir(S, null, { t: 'temps' }, true); assert.equal(S.tour, 1); assert.ok(M.vue(S, 1).reste > 29000);
  indices(S, true); assert.equal(S.phase, 'debat'); S.echeance = Date.now() - 1; M.agir(S, null, { t: 'temps' }, true); assert.equal(S.phase, 'vote'); assert.equal(S.echeance, null);
});
test('indices écrits : obligatoires et visibles', () => {
  const S = partie(4); S.reglages.oral = false; cartes(S); depart(S); const p = M.orateur(S);
  M.agir(S, p, { t: 'indice', tour: 0, mot: '  ' }); assert.equal(S.tour, 0); M.agir(S, p, { t: 'indice', tour: 0, mot: ' ninja  blond ' }); assert.equal(S.tour, 1);
  assert.deepEqual(M.vue(S, 2).indices, [{ pid: p, tour: 1, manche: 1, mot: 'ninja blond' }]); M.agir(S, 1, { t: 'indice', tour: 1, passer: true }, true); assert.equal(S.tour, 2);
});
test('vote blanc', () => {
  const S = partie(4); cartes(S); indices((depart(S), S)); [1, 2, 3].forEach(p => M.agir(S, p, { t: 'vote', pour: 0 })); assert.equal(S.phase, 'vote'); M.agir(S, 4, { t: 'vote', pour: 1 }); assert.equal(S.sortie.pid, 1);
  const T = partie(4); cartes(T); depart(T); indices(T); [1, 2, 3, 4].forEach(p => M.agir(T, p, { t: 'vote', pour: 0 })); assert.equal(T.phase, 'sortie'); assert.equal(T.sortie.pid, null);
});
test('pari secret, statistiques et historique', () => {
  const S = partie(4); cartes(S); depart(S); indices(S); const u = S.joueurs.find(j => j.role === 'undercover'), c = S.joueurs.find(j => j.role === 'civil');
  M.agir(S, c.pid, { t: 'pari', pour: u.pid }); M.agir(S, c.pid, { t: 'pari', pour: c.pid }); assert.equal(S.paris[c.pid], u.pid, 'un seul pari');
  assert.ok(!JSON.stringify(M.vue(S, u.pid)).includes('paris"')); eliminer(S, u.pid); M.agir(S, 1, { t: 'continuer' }, true);
  assert.equal(c.score, 4); assert.equal(S.stats[c.nom.toLowerCase()].paris, 1); assert.equal(S.stats[u.nom.toLowerCase()].elimine, 1); assert.equal(S.historique[0].uc[0], u.nom);
});
test('tournoi de 5 parties puis podium', () => {
  const S = M.nouvelEtat('T'); for (let i = 0; i < 4; i++) M.ajouter(S, { nom: 'J' + i }); S.reglages.tournoi = true; S.joueurs[0].score = 99;
  for (let k = 1; k <= 5; k++) { M.agir(S, 1, { t: 'lancer' }, true, P); assert.equal(S.tournoi.n, k); if (k === 1) assert.equal(S.joueurs[0].score, 0); if (k < 5) M.agir(S, 1, { t: 'podium' }, true); cartes(S); depart(S); indices(S); eliminer(S, 2); if (S.sortie.role === 'blanc') M.agir(S, 2, { t: 'deviner', mot: 'zz' }); M.agir(S, 1, { t: 'continuer' }, true); assert.equal(S.phase, 'fin'); }
  M.agir(S, 1, { t: 'lancer' }, true, P); assert.equal(S.phase, 'fin'); M.agir(S, 1, { t: 'podium' }, true); assert.equal(S.phase, 'podium'); M.agir(S, 1, { t: 'salon' }, true); assert.equal(S.tournoi, null);
});
test('pari raté : un point de moins, rien si on ne parie pas', () => {
  const S = partie(4); cartes(S); depart(S); indices(S); const u = S.joueurs.find(j => j.role === 'undercover'), [a, b] = S.joueurs.filter(j => j.role === 'civil');
  M.agir(S, a.pid, { t: 'pari', pour: b.pid }); M.agir(S, b.pid, { t: 'pari', pour: 0 }); M.agir(S, u.pid, { t: 'pari', pour: a.pid }); eliminer(S, u.pid); M.agir(S, 1, { t: 'continuer' }, true);
  assert.deepEqual([a.score, b.score, u.score], [1, 2, -1]); const v = M.vue(S, a.pid).joueurs; assert.ok(v.find(j => j.pid === a.pid).pariPerdu); assert.ok(!v.find(j => j.pid === b.pid).pariPerdu);
});
test('sans limite de temps : pas de chrono, le débat attend les joueurs', () => {
  const S = partie(4); Object.assign(S.reglages, { tempsIndice: 0, tempsDebat: 0 }); cartes(S); depart(S); assert.equal(M.vue(S, 1).reste, null); indices(S, true); assert.equal(S.phase, 'debat'); assert.equal(S.echeance, null);
  M.agir(S, null, { t: 'temps' }, true); assert.equal(S.phase, 'debat'); S.joueurs.forEach(j => M.agir(S, j.pid, { t: 'pret' })); assert.equal(S.phase, 'vote');
});
test('salon vide : les rôles sont toujours définis', () => { for (const auto of [true, false]) { const S = M.nouvelEtat('V'); S.reglages.auto = auto; assert.deepEqual(M.vue(S, null, true).roles, { uc: 1, mw: 0 }); } });
