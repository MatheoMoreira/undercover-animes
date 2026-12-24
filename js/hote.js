// L'appareil hôte : il garde l'état complet et envoie à chacun sa propre vue.
import * as M from './moteur.js';
import PAIRES from './paires.js';
import { heberger } from './reseau.js';
import { former } from './anilist.js';

export const DUREE_ROUE = 10600;
// Un personnage déjà présent dans nos listes garde le nom que tout le monde connaît.
const connus = new Map(PAIRES.filter(p => p.c === 'perso').flatMap(p => p.w).filter(m => m.img).map(m => [m.img, m]));
const connu0 = m => connus.has(m.img) ? { ...connus.get(m.img), alt: [...(connus.get(m.img).alt || []), ...m.alt, m.n] } : m;
// « Luffy » suffit pour « Luffy Monkey ».
const connu = m => { const x = connu0(m); return { ...x, alt: [...(x.alt || []), ...m.n.split(/\s+/).filter(t => t.length > 2)] }; };
const image = u => /^https:\/\/s4\.anilist\.co\/[\w\/.-]+$/.test(u) ? u : '';
const propre = m => m && typeof m.n === 'string' && m.n.trim() ? connu({ n: m.n.trim().slice(0, 40), s: String(m.s || '').slice(0, 60), img: image(m.img), alt: (Array.isArray(m.alt) ? m.alt : []).slice(0, 6).map(x => String(x).slice(0, 40)) }) : null;

const CLE = 'uc.hote', DUREE = 8 * 3600e3;
const lire = () => { try { const x = JSON.parse(localStorage.getItem(CLE)); return x && Date.now() - x.quand < DUREE ? x.S : null; } catch { return null; } };
const lireExclus = () => { try { return JSON.parse(localStorage.getItem('uc.exclus')) || []; } catch { return []; } };
export const partieGardee = () => lire()?.code || null;
export const nouveauCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');

export function creerHote({ nom, reprendre }, maj) {
  let S = reprendre ? lire() : null;
  if (S) S.joueurs.forEach(j => { j.enLigne = j.local || j.pid === S.hote; });
  else {
    S = M.nouvelEtat(nouveauCode()); S.reglages.exclus = lireExclus();
    try { S.utilisees = JSON.parse(localStorage.getItem('uc.utilisees')) || []; } catch {}
    try { S.ajouts = (JSON.parse(localStorage.getItem('uc.ajouts')) || []).map(a => ({ ...a, pid: null })); } catch {}
    S.hote = nom ? M.ajouter(S, { nom }).pid : null;
  }
  S.ajouts ??= []; S.mj ??= null; S.reglages.exclus ??= lireExclus(); if (!S.reglages.cats.includes('ajout') && !S.reglages.vuAjout) S.reglages.cats.push('ajout'); S.reglages.vuAjout = true;
  const toutes = () => [...PAIRES, ...S.ajouts.filter(a => a.etat === 'ok').map(a => ({ c: 'ajout', l: 1, w: a.w }))];
  const liens = new Map(); let minuteurRoue = null, occupe = false, ferme = false; let reseau = 'attente';
  // Si l'hôte est un simple écran, le premier joueur connecté peut aussi faire avancer la partie.
  const chef = pid => pid === S.hote || pid === S.mj || (S.hote == null && S.joueurs.find(j => j.enLigne && !j.local)?.pid === pid);
  const vueHote = () => ({
    ...M.vue(S, S.hote, true), hote: true, reseau, hotePid: S.hote, reglages: S.reglages, nbPaires: S.mj != null ? 1 : M.pairesPossibles(S, toutes()).length,
    locaux: S.joueurs.filter(j => j.local).map(j => { const v = M.vue(S, j.pid); return { pid: j.pid, carte: v.carte, monVote: v.monVote }; }),
  });
  const diffuser = () => {
    try { localStorage.setItem(CLE, JSON.stringify({ quand: Date.now(), S })); localStorage.setItem('uc.utilisees', JSON.stringify(S.utilisees)); localStorage.setItem('uc.exclus', JSON.stringify(S.reglages.exclus)); localStorage.setItem('uc.ajouts', JSON.stringify(S.ajouts.filter(a => a.etat === 'ok'))); } catch {}
    clearTimeout(minuteurRoue);
    if (S.phase === 'roue') minuteurRoue = setTimeout(() => { M.agir(S, null, { t: 'depart' }, true); diffuser(); }, Math.max(0, S.roue.debut + DUREE_ROUE - Date.now()));
    for (const [c, pid] of liens) if (c.open) c.send({ t: 'vue', v: M.vue(S, pid, chef(pid)) });
    maj(vueHote());
  };
  // Un ajout à la fois : AniList limite le nombre de demandes par minute.
  const completer = async () => {
    const a = S.ajouts.find(x => x.etat === 'attente'); if (!a || occupe || ferme) return;
    occupe = true; let pause = 700;
    try {
      const w = (await former(a.id)).map(connu);
      Object.assign(a, { etat: 'ok', w, n: w[0].n, img: w[0].img });
    } catch (e) { if (e.message !== 'inconnu' && (a.essais = (a.essais || 0) + 1) < 5) pause = 15000; else a.etat = 'echec'; }
    occupe = false; diffuser(); setTimeout(completer, pause);
  };
  const agir = (pid, a, estChef) => {
    if (a?.t === 'ajouter') {
      const id = a.id, j = S.joueurs.find(x => x.pid === pid);
      if (!Number.isInteger(id) || S.ajouts.some(x => x.id === id && x.etat !== 'echec') || S.ajouts.length >= 80 || (j && S.ajouts.filter(x => x.pid === pid).length >= 10)) return;
      S.ajouts = S.ajouts.filter(x => x.id !== id);
      S.ajouts.push({ id, n: String(a.n || '').slice(0, 40), img: image(a.img), de: j?.nom || 'l’hôte', pid, etat: 'attente' });
      completer();
    } else if (a?.t === 'enlever') S.ajouts = S.ajouts.filter(x => !(x.id === a.id && (estChef && pid === S.hote || pid != null && x.pid === pid)));
    else if (a?.t === 'paire') {
      const civil = propre(a.civil), undercover = propre(a.undercover);
      M.agir(S, pid, { t: 'paire', paire: civil && undercover && M.cleMot(civil) !== M.cleMot(undercover) ? { civil, undercover } : null }, estChef);
    } else M.agir(S, pid, a, estChef, toutes());
  };
  const net = heberger(S.code, {
    etat: e => { reseau = e; maj(vueHote()); },
    coupure: c => { const pid = liens.get(c); liens.delete(c); const j = S.joueurs.find(x => x.pid === pid); if (j && ![...liens.values()].includes(pid)) { j.enLigne = false; diffuser(); } },
    message(c, m) {
      if (m.t === 'bonjour') {
        if (typeof m.jeton !== 'string' || m.jeton.length < 16) return;
        let j = S.joueurs.find(x => x.jeton === m.jeton);
        if (!j) j = M.ajouter(S, { jeton: m.jeton.slice(0, 64), nom: m.nom });
        if (!j) return c.send({ t: 'fin', raison: 'La partie est complète.' });
        for (const [v, pid] of liens) if (pid === j.pid && v !== c) { liens.delete(v); v.close(); }
        j.enLigne = true; liens.set(c, j.pid); return diffuser();
      }
      const pid = liens.get(c); if (pid == null) return;
      if (m.t === 'partir') { liens.delete(c); M.retirer(S, pid); }
      else if (m.t === 'agir') agir(pid, m.a, chef(pid));
      diffuser();
    },
  });
  diffuser(); completer();
  return {
    agir(a, pid = S.hote) { agir(pid, a, true); diffuser(); },
    regler(r) { Object.assign(S.reglages, r); diffuser(); },
    ajouterLocal(n) { M.ajouter(S, { nom: n, local: true }); diffuser(); },
    jouer(n) { if (S.hote != null) { M.retirer(S, S.hote); S.hote = null; } else S.hote = M.ajouter(S, { nom: n })?.pid ?? null; diffuser(); },
    retirer(pid) { for (const [c, p] of liens) if (p === pid) { c.send({ t: 'fin', raison: 'L’hôte t’a retiré de la partie.' }); liens.delete(c); setTimeout(() => c.close(), 500); } M.retirer(S, pid); diffuser(); },
    fermer() { ferme = true; clearTimeout(minuteurRoue); for (const c of liens.keys()) c.send({ t: 'fin', raison: 'L’hôte a fermé la partie.' }); liens.clear(); localStorage.removeItem(CLE); setTimeout(() => net.fermer(), 400); },
  };
}
