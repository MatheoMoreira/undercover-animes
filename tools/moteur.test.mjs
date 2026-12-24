import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../js/moteur.js';
const P = [{ c: 'perso', l: 1, w: [{ n: 'Naruto', alt: ['Naruto Uzumaki'] }, { n: 'Boruto' }] }, { c: 'titre', l: 1, w: [{ n: 'Death Note' }, { n: 'Code Geass' }] }, { c: 'univers', l: 2, w: [{ n: 'Stand' }, { n: 'Alter' }] }];
const partie = (n, r) => { const S = M.nouvelEtat('TEST'); for (let i = 0; i < n; i++) M.ajouter(S, { jeton: 't' + i, nom: 'J' + i }); if (r) Object.assign(S.reglages, { auto: false }, r); M.agir(S, 1, { t: 'lancer' }, true, P); return S; };
const cartes = S => M.vivants(S).forEach(j => M.agir(S, j.pid, { t: 'vu' }));
const indices = S => { while (S.phase === 'indices') M.agir(S, S.file[S.tour], { t: 'indice', tour: S.tour }); };
const eliminer = (S, c) => M.vivants(S).forEach(j => M.agir(S, j.pid, { t: 'vote', pour: j.pid === c ? M.vivants(S).find(x => x.pid !== c).pid : c }));

test('parties aléatoires : toujours une fin, jamais de fuite', () => {
  for (let k = 0; k < 3000; k++) {
    const n = 3 + k % 14, S = partie(n, k % 2 ? { uc: k % 4, mw: k % 3 } : null); let g = 0;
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
      else if (S.phase === 'indices') { assert.notEqual(S.joueurs.find(j => j.pid === S.file[0]).role, 'blanc'); indices(S); }
      else if (S.phase === 'vote') { const c = S.candidats || M.vivants(S).map(j => j.pid);
        for (const j of M.vivants(S)) { if (S.phase !== 'vote') break; const o = (S.candidats || c).filter(p => p !== j.pid); if (o.length) M.agir(S, j.pid, { t: 'vote', pour: o[Math.random() * o.length | 0] }); }
      } else if (S.phase === 'sortie') { if (S.sortie.role === 'blanc') M.agir(S, S.sortie.pid, { t: 'deviner', mot: 'zzz' }); M.agir(S, 1, { t: 'continuer' }, true); }
    }
  }
});
test('civils gagnent quand l’undercover sort', () => {
  const S = partie(4); cartes(S); indices(S); const u = S.joueurs.find(j => j.role === 'undercover');
  eliminer(S, u.pid); assert.equal(S.sortie.pid, u.pid); M.agir(S, 1, { t: 'continuer' }, true);
  assert.equal(S.gagnant, 'civil'); assert.deepEqual(S.joueurs.map(j => j.score).sort((a, b) => a - b), [0, 2, 2, 2]);
});
test('égalité : second vote limité, puis personne ne sort', () => {
  const S = partie(4); cartes(S); indices(S);
  const v = () => [[1, 2], [2, 1], [3, 1], [4, 2]].forEach(([d, p]) => M.agir(S, d, { t: 'vote', pour: p }));
  v(); assert.deepEqual(S.candidats, [1, 2]); M.agir(S, 3, { t: 'vote', pour: 4 }); assert.equal(S.votes[3], undefined);
  v(); assert.equal(S.phase, 'sortie'); assert.equal(S.sortie.pid, null); assert.equal(M.vivants(S).length, 4);
});
test('Mr. White devine et gagne seul', () => {
  const S = partie(5, { uc: 1, mw: 1 }); cartes(S); indices(S); const b = S.joueurs.find(j => j.role === 'blanc');
  eliminer(S, b.pid); M.agir(S, 1, { t: 'continuer' }, true); assert.equal(S.phase, 'sortie', 'doit attendre son essai');
  M.agir(S, b.pid, { t: 'deviner', mot: S.paire.civil.n.toUpperCase() }); assert.equal(S.gagnant, 'blanc'); assert.equal(b.score, 6);
  assert.equal(S.joueurs.reduce((s, j) => s + j.score, 0), 6);
});
test('comparaison des mots', () => {
  const [n, b] = P[0].w; assert.ok(M.bonMot('narutó', n, b)); assert.ok(M.bonMot('Narutoo', n, b)); assert.ok(!M.bonMot('Boruto', n, b)); assert.ok(!M.bonMot('', n, b)); assert.ok(M.bonMot('deathnote', { n: 'Death Note' }));
});
test('double appui et non-chef', () => {
  const S = partie(4); M.agir(S, 2, { t: 'forcer' }, false); assert.equal(S.phase, 'cartes'); cartes(S); const p = S.file[0];
  M.agir(S, p, { t: 'indice', tour: 0 }, true); M.agir(S, p, { t: 'indice', tour: 0 }, true); assert.equal(S.tour, 1);
});
test('départs en cours de partie, à chaque phase', () => {
  for (let k = 0; k < 800; k++) { const S = partie(6); if (k % 4) cartes(S); if (k % 4 > 1) indices(S); if (k % 4 === 3) M.agir(S, 1, { t: 'vote', pour: 2 });
    while (S.joueurs.length > 1) { M.retirer(S, S.joueurs[Math.random() * S.joueurs.length | 0].pid); if (S.phase === 'indices') assert.ok(S.file.includes(S.file[S.tour])); S.joueurs.forEach(j => M.vue(S, j.pid)); }
    assert.equal(S.phase, 'fin'); }
});
test('pas de répétition de paire et noms en double', () => {
  const S = partie(3, { uc: 1 }); const a = S.utilisees[0]; S.phase = 'fin'; M.agir(S, 1, { t: 'lancer' }, true, P); assert.notEqual(S.utilisees[1], a);
  assert.equal(M.ajouter(S, { nom: 'j0' }).nom, 'j0 2');
});
