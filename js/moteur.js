// Règles du jeu. Aucun accès au réseau ni à l'écran : tout passe par un état `S`,
// que seul l'hôte possède, et par `vue()`, qui ne donne à chacun que ce qu'il a le droit de voir.
const COULEURS = 10;
export const POINTS = { civil: 2, undercover: 10, blanc: 6 };
export const MIN = 3, MAX = 16, PARI = 2, MALUS = 1, TOURNOI = 5;
export const DEFAUTS = { auto: true, uc: 1, mw: 0, cats: ['perso', 'titre', 'univers', 'ajout'], tout: false, exclus: [], tours: 2, unVote: true, oral: true, tempsIndice: 30, tempsDebat: 90, depouillement: true, pari: true, tournoi: false, theme: 'manga' };

const hasard = n => Math.floor(Math.random() * n);
export const melanger = t => { const a = [...t]; for (let i = a.length - 1; i > 0; i--) { const j = hasard(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export const maxImposteurs = n => Math.max(1, Math.floor((n - 1) / 2));
export const rolesAuto = n => n < 5 ? { uc: 1, mw: 0 } : n < 7 ? { uc: 1, mw: 1 } : n < 10 ? { uc: 2, mw: 1 } : { uc: 3, mw: 1 };
export const roles = S => {
  const n = participants(S).length;
  if (S.reglages.auto) return rolesAuto(n);
  const max = maxImposteurs(n), uc = Math.min(S.reglages.uc, max);
  const mw = Math.min(S.reglages.mw, max - uc);
  return uc + mw ? { uc, mw } : { uc: 1, mw: 0 };
};

export const nouvelEtat = code => ({
  code, phase: 'salon', joueurs: [], suivantPid: 1, manche: 0, partie: 0,
  reglages: structuredClone(DEFAUTS), ajouts: [], tournoi: null, paris: {}, prets: {}, indices: [], echeance: null, stats: {}, historique: [], mj: null, mjPaire: null,
  paire: null, file: [], tour: 0, roue: null, votes: {}, candidats: null, sortie: null, gagnant: null, utilisees: [],
});

export const nbTours = S => S.reglages.tours || 2;
export const orateur = S => S.file[S.tour % S.file.length];
const trouver = (S, pid) => S.joueurs.find(j => j.pid === pid);
// Le maître du jeu choisit les mots et ne joue pas.
export const participants = S => S.joueurs.filter(j => j.pid !== S.mj);
export const vivants = S => S.joueurs.filter(j => j.enJeu && j.vivant);

export function ajouter(S, { jeton, nom, local = false }) {
  if (S.joueurs.length >= MAX) return null;
  const base = String(nom || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Joueur';
  let n = base, i = 2;
  while (S.joueurs.some(j => j.nom.toLowerCase() === n.toLowerCase())) n = `${base} ${i++}`;
  const prises = S.joueurs.map(j => j.teinte);
  let teinte = 0; while (prises.includes(teinte) && teinte < COULEURS - 1) teinte++;
  const j = { pid: S.suivantPid++, jeton, nom: n, teinte, local, enLigne: true, score: 0, gain: 0, enJeu: false, vivant: false, role: null, vu: false };
  S.joueurs.push(j);
  return j;
}

export function retirer(S, pid) {
  const j = trouver(S, pid); if (!j) return;
  const enCours = !['salon', 'fin', 'podium'].includes(S.phase) && j.enJeu && j.vivant;
  S.joueurs = S.joueurs.filter(x => x !== j);
  delete S.paris[pid]; delete S.prets[pid];
  if (S.mj === pid) S.mj = S.mjPaire = null;
  delete S.votes[pid];
  for (const k in S.votes) if (S.votes[k] === pid) delete S.votes[k];
  if (S.candidats) { S.candidats = S.candidats.filter(x => x !== pid); if (S.candidats.length < 2) S.candidats = null; }
  const pos = S.file.indexOf(pid);
  if (pos >= 0) {
    const n = S.file.length, faits = Math.floor(S.tour / n), rang = S.tour % n;
    S.file.splice(pos, 1); S.tour = faits * (n - 1) + rang - (pos < rang ? 1 : 0);
  }
  if (S.sortie?.pid === pid) S.sortie.essai ??= { mot: '', ok: false };
  if (!enCours) return;
  if (verifierFin(S)) return;
  if (S.phase === 'roue' && S.roue.pid === pid) ouvrirRoue(S);
  else if (S.phase === 'indices' && S.tour >= S.file.length * nbTours(S)) ouvrirDebat(S);
  else if (S.phase === 'indices' && S.file[pos] !== undefined) armer(S, S.reglages.tempsIndice);
  else if (S.phase === 'debat') tousPrets(S);
  else if (S.phase === 'vote') depouiller(S);
}

const clePaire = p => p.w.map(cleMot).join('|');
export const cleMot = m => m.n + '/' + (m.s || '');
export const pairesPossibles = (S, paires) => paires.filter(p => !p.w.some(m => S.reglages.exclus?.includes(cleMot(m))) && S.reglages.cats.includes(p.c) && (S.reglages.tout || p.l === 1));
export function choisirPaire(S, paires) {
  const ok = pairesPossibles(S, paires); if (!ok.length) return null;
  let dispo = ok.filter(p => !S.utilisees.includes(clePaire(p)));
  if (!dispo.length) { const cles = ok.map(clePaire); S.utilisees = S.utilisees.filter(c => !cles.includes(c)); dispo = ok; }
  // Les ajouts des joueurs sortent une fois sur deux, sinon ils seraient noyés dans la liste.
  const ajouts = dispo.filter(p => p.c === 'ajout');
  if (ajouts.length && Math.random() < .5) dispo = ajouts;
  const p = dispo[hasard(dispo.length)];
  S.utilisees.push(clePaire(p));
  const [civil, undercover] = melanger(p.w);
  return { civil, undercover };
}

export function lancer(S, paires) {
  const jouent = participants(S), n = jouent.length;
  if (n < MIN || (S.tournoi && S.tournoi.n >= TOURNOI)) return;
  const paire = S.mj != null ? S.mjPaire : choisirPaire(S, paires); if (!paire) return;
  const { uc, mw } = roles(S);
  S.paire = paire; S.mjPaire = null;
  if (S.reglages.tournoi && !S.tournoi) { S.tournoi = { n: 0 }; S.joueurs.forEach(j => { j.score = 0; }); }
  if (S.tournoi) S.tournoi.n++;
  Object.assign(S, { paris: {}, prets: {}, indices: [], echeance: null });
  const r = melanger([...Array(uc).fill('undercover'), ...Array(mw).fill('blanc'), ...Array(n - uc - mw).fill('civil')]);
  S.joueurs.forEach(j => Object.assign(j, { role: null, enJeu: false, vivant: false, gain: 0 }));
  jouent.forEach((j, i) => Object.assign(j, { role: r[i], enJeu: true, vivant: true, vu: false, gain: 0 }));
  Object.assign(S, { phase: 'cartes', manche: 1, partie: S.partie + 1, votes: {}, candidats: null, sortie: null, gagnant: null, roue: null, ordre: melanger(S.joueurs.map(j => j.pid)) });
}

// La roue désigne qui commence. Mr. White n'est jamais tiré : il n'aurait aucun indice à imiter.
// Si possible, ce n'est pas la même personne qu'à la manche précédente.
// Une fois sur deux, elle s'arrête tout près du bord : on croit qu'elle va basculer sur le voisin.
const arretRoue = () => Math.random() < .5 ? .12 + Math.random() * .76 : Math.random() < .5 ? .05 + Math.random() * .05 : .9 + Math.random() * .05;
function ouvrirRoue(S) {
  const v = vivants(S), avant = S.roue?.pid;
  let p = v.filter(j => j.role !== 'blanc'); if (p.length > 1) p = p.filter(j => j.pid !== avant);
  const pid = p[hasard(p.length)].pid;
  const f = S.ordre.filter(x => v.some(j => j.pid === x)), d = f.indexOf(pid);
  Object.assign(S, { phase: 'roue', roue: { pid, noms: f, arret: arretRoue(), debut: Date.now() }, file: [...f.slice(d), ...f.slice(0, d)], tour: 0, votes: {}, candidats: null, sortie: null });
}
// Les minuteurs sont des heures de fin ; c'est l'hôte qui appelle « temps » quand elles sont passées.
const armer = (S, secondes) => { S.echeance = secondes ? Date.now() + secondes * 1000 : null; };
function ouvrirVote(S) { Object.assign(S, { phase: 'vote', votes: {}, candidats: null, echeance: null }); }
function ouvrirDebat(S) {
  Object.assign(S, { phase: 'debat', prets: {} }); armer(S, S.reglages.tempsDebat);
}
const tousPrets = S => { const v = vivants(S).filter(j => !j.local); if (v.length && v.every(j => S.prets[j.pid])) ouvrirVote(S); };
function avancer(S, mot) {
  if (!S.reglages.oral) S.indices.push({ pid: orateur(S), tour: Math.floor(S.tour / S.file.length) + 1, manche: S.manche, mot });
  S.tour++;
  if (S.tour >= S.file.length * nbTours(S)) ouvrirDebat(S); else armer(S, S.reglages.tempsIndice);
}

export function depouiller(S, forcer = false) {
  const v = vivants(S);
  if (!forcer && v.some(j => !(j.pid in S.votes))) return;
  const total = {};
  for (const c of Object.values(S.votes)) if (c) total[c] = (total[c] || 0) + 1;
  const max = Math.max(0, ...Object.values(total));
  const tete = Object.keys(total).map(Number).filter(p => total[p] === max);
  if (tete.length > 1 && !S.candidats) return Object.assign(S, { candidats: tete, votes: {} });
  // Dans le désordre, mais la voix décisive en dernier : c'est elle qu'on attend au dépouillement.
  const detail = melanger(Object.entries(S.votes).map(([de, pour]) => [+de, pour]));
  const clef = detail.findIndex(d => tete.length && d[1] === tete[0]); if (clef >= 0) detail.push(...detail.splice(clef, 1));
  if (tete.length !== 1) S.sortie = { pid: null, detail };
  else {
    const j = trouver(S, tete[0]); j.vivant = false;
    S.sortie = { pid: j.pid, role: j.role, detail, essai: null };
  }
  S.phase = 'sortie';
}

function verifierFin(S) {
  const v = vivants(S), civils = v.filter(j => j.role === 'civil').length;
  if (v.length === civils) return finir(S, 'civil');
  if (civils <= 1) return finir(S, 'imposteurs');
  return false;
}
function finir(S, gagnant) {
  S.phase = 'fin'; S.gagnant = gagnant; S.echeance = null;
  const avecUc = S.joueurs.some(j => j.role === 'undercover');
  const ucVivant = vivants(S).some(j => j.role === 'undercover');
  for (const j of S.joueurs) {
    if (!j.enJeu) continue;
    const gagne = gagnant === 'civil' ? j.role === 'civil'
      : gagnant === 'blanc' ? j.pid === S.sortie.pid
      : j.role === 'undercover' ? ucVivant : j.role === 'blanc' && j.vivant;
    const cible = S.paris[j.pid] && trouver(S, S.paris[j.pid]);
    j.pariGagne = !!cible && cible.role === (avecUc ? 'undercover' : 'blanc');
    j.pariPerdu = !!cible && !j.pariGagne; // la personne visée est partie : ni bonus ni malus
    j.gain = (gagne ? POINTS[j.role] : 0) + (j.pariGagne ? PARI : j.pariPerdu ? -MALUS : 0); j.score += j.gain;
    const s = S.stats[j.nom.toLowerCase()] ??= { nom: j.nom, parties: 0, victoires: 0, imposteur: 0, menteur: 0, elimine: 0, paris: 0, points: 0 };
    s.nom = j.nom; s.parties++; s.points += j.gain; if (gagne) s.victoires++; if (!j.vivant) s.elimine++; if (j.pariGagne) s.paris++;
    if (j.role !== 'civil') { s.imposteur++; if (gagne) s.menteur++; }
  }
  const noms = r => S.joueurs.filter(j => j.enJeu && j.role === r).map(j => j.nom);
  S.historique.unshift({ quand: Date.now(), civil: S.paire.civil.n, undercover: S.paire.undercover.n, gagnant, uc: noms('undercover'), mw: noms('blanc') });
  S.historique.length = Math.min(S.historique.length, 40);
  return true;
}

const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function distance(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
  return p[b.length];
}
export function bonMot(essai, mot, autre) {
  const e = plat(essai).replace(/ /g, ''); if (!e) return false;
  const colle = x => plat(x).replace(/ /g, ''), formes = m => [m.n, ...(m.alt || [])].map(colle);
  if (colle(mot.n) === e) return true;
  if (autre && formes(autre).includes(e)) return false; // « Boruto » ne vaut pas « Naruto », « Uchiha » ne départage pas deux frères
  if (formes(mot).includes(e)) return true;
  return formes(mot).some(f => distance(e, f) <= (f.length < 5 ? 0 : f.length < 9 ? 1 : 2));
}

// `chef` : la personne a le droit de faire avancer la partie.
export function agir(S, pid, a, chef, paires) {
  const j = trouver(S, pid), actif = j?.enJeu && j.vivant;
  switch (a?.t) {
    case 'lancer': if (chef && (S.phase === 'salon' || S.phase === 'fin')) lancer(S, paires); break;
    case 'mj':
      if (S.phase !== 'salon' && S.phase !== 'fin') break;
      if (a.actif && S.mj == null && j && !j.local) { S.mj = pid; S.mjPaire = null; }
      else if (!a.actif && (chef || S.mj === pid)) S.mj = S.mjPaire = null;
      break;
    case 'paire': if (S.mj != null && S.mj === pid && (S.phase === 'salon' || S.phase === 'fin')) S.mjPaire = a.paire; break;
    case 'salon': if (chef && S.phase !== 'salon') {
      S.phase = 'salon'; S.joueurs.forEach(x => Object.assign(x, { enJeu: false, vivant: false, role: null })); S.paire = null; S.sortie = null; S.tournoi = null; S.echeance = null;
    } break;
    case 'vu': if (S.phase === 'cartes' && actif) { j.vu = true; if (vivants(S).every(x => x.vu)) ouvrirRoue(S); } break;
    case 'depart': if (chef && S.phase === 'roue') { S.phase = 'indices'; armer(S, S.reglages.tempsIndice); } break;
    case 'temps': // appelé par l'hôte seulement
      if (!chef || !S.echeance || Date.now() < S.echeance - 50) break;
      if (S.phase === 'indices') avancer(S, ''); else if (S.phase === 'debat') ouvrirVote(S);
      break;
    case 'pret': if (S.phase === 'debat' && actif) { S.prets[pid] = !S.prets[pid]; tousPrets(S); } break;
    case 'pari': {
      const c = trouver(S, a.pour);
      if (S.reglages.pari && S.phase === 'vote' && actif && !(pid in S.votes) && !(pid in S.paris) && (a.pour === 0 || c?.enJeu)) S.paris[pid] = a.pour; // 0 : pas de pari
    } break;
    case 'podium': if (chef && S.phase === 'fin' && S.tournoi?.n >= TOURNOI) S.phase = 'podium'; break;
    case 'indice': // `tour` évite qu'un double appui saute quelqu'un
      if (S.phase === 'indices' && a.tour === S.tour && (chef || orateur(S) === pid)) {
        const mot = String(a.mot || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (S.reglages.oral || mot || (chef && a.passer)) avancer(S, mot);
      } break;
    case 'vote': {
      const c = trouver(S, a.pour);
      if (S.phase === 'vote' && actif && a.pour === 0) { S.votes[pid] = 0; depouiller(S); }
      else if (S.phase === 'vote' && actif && c?.enJeu && c.vivant && c !== j && (!S.candidats || S.candidats.includes(c.pid))) { S.votes[pid] = c.pid; depouiller(S); }
    } break;
    case 'forcer':
      if (!chef) break;
      if (S.phase === 'cartes') ouvrirRoue(S); else if (S.phase === 'debat') ouvrirVote(S); else if (S.phase === 'vote') depouiller(S, true);
      break;
    case 'deviner':
      if (S.phase === 'sortie' && S.sortie.role === 'blanc' && !S.sortie.essai && (S.sortie.pid === pid || chef && a.passer)) {
        const mot = a.passer ? '' : String(a.mot || '').trim().slice(0, 40);
        if (!mot && !a.passer) break;
        S.sortie.essai = { mot, ok: bonMot(mot, S.paire.civil, S.paire.undercover) };
        if (S.sortie.essai.ok) finir(S, 'blanc');
      } break;
    case 'continuer':
      if (!chef || S.phase !== 'sortie' || (S.sortie.role === 'blanc' && !S.sortie.essai)) break;
      // Un seul vote : il suffit d'avoir sorti un imposteur pour que les Civils gagnent.
      if (S.reglages.unVote) finir(S, S.sortie.pid && S.sortie.role !== 'civil' ? 'civil' : 'imposteurs');
      else if (!verifierFin(S)) { S.manche++; ouvrirRoue(S); }
      break;
  }
}

const carte = (S, j) => !j?.enJeu || !S.paire ? null : j.role === 'blanc' ? { blanc: true } : { n: S.paire[j.role].n, s: S.paire[j.role].s, img: S.paire[j.role].img };

export function vue(S, pid, chef = false) {
  const moi = trouver(S, pid), fin = S.phase === 'fin' || S.phase === 'podium', repos = fin || S.phase === 'salon', mj = !!moi && S.mj === pid;
  return {
    code: S.code, phase: S.phase, manche: S.manche, partie: S.partie, pid: moi?.pid ?? null, chef,
    joueurs: S.joueurs.map(j => ({
      pid: j.pid, nom: j.nom, teinte: j.teinte, enLigne: j.enLigne, local: j.local, score: j.score, gain: fin ? j.gain : 0, enJeu: j.enJeu, vivant: j.vivant,
      mj: j.pid === S.mj, role: fin || mj || (j.enJeu && !j.vivant) ? j.role : null, vu: j.vu, aVote: j.pid in S.votes, pret: !!S.prets[j.pid], pariGagne: fin && !!j.pariGagne, pariPerdu: fin && !!j.pariPerdu,
    })),
    roles: S.joueurs.length ? roles(S) : null,
    mj: S.mj == null ? null : { pid: S.mj, pret: !!S.mjPaire }, choix: mj && S.mjPaire ? { civil: carteDe(S.mjPaire.civil), undercover: carteDe(S.mjPaire.undercover) } : null,
    carte: S.phase === 'salon' ? null : carte(S, moi),
    roue: S.phase === 'roue' ? { pid: S.roue.pid, noms: S.roue.noms, arret: S.roue.arret, ecoule: Math.max(0, Date.now() - S.roue.debut) } : null,
    r: { oral: S.reglages.oral, depouillement: S.reglages.depouillement, pari: S.reglages.pari, theme: S.reglages.theme, tempsIndice: S.reglages.tempsIndice, tempsDebat: S.reglages.tempsDebat, tournoi: S.reglages.tournoi },
    reste: S.echeance ? Math.max(0, S.echeance - Date.now()) : null, indices: S.reglages.oral ? [] : S.indices, tournoi: S.tournoi && { n: S.tournoi.n, total: TOURNOI },
    aParie: pid in S.paris, stats: repos ? Object.values(S.stats) : null, historique: repos ? S.historique : null,
    ajouts: repos ? S.ajouts.map(a => ({ id: a.id, n: a.n, img: a.img, de: a.de, etat: a.etat, mien: a.pid === pid && pid != null })) : [],
    parle: S.phase === 'indices' ? orateur(S) : null, tours: nbTours(S), unVote: !!S.reglages.unVote, file: ['indices', 'debat', 'vote'].includes(S.phase) ? S.file : [], tour: S.tour,
    monVote: S.votes[pid] ?? null, candidats: S.candidats,
    sortie: S.phase === 'sortie' || fin ? S.sortie : null,
    gagnant: fin ? S.gagnant : null, paire: S.paire && (fin || mj) ? { civil: carteDe(S.paire.civil), undercover: carteDe(S.paire.undercover) } : null,
  };
}
const carteDe = m => ({ n: m.n, s: m.s, img: m.img });
