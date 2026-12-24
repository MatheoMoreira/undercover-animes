// L'appareil hôte : il garde l'état complet et envoie à chacun sa propre vue.
import * as M from './moteur.js';
import PAIRES from './paires.js';
import { heberger } from './reseau.js';

const CLE = 'uc.hote', DUREE = 8 * 3600e3;
const lire = () => { try { const x = JSON.parse(localStorage.getItem(CLE)); return x && Date.now() - x.quand < DUREE ? x.S : null; } catch { return null; } };
export const partieGardee = () => lire()?.code || null;
export const nouveauCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');

export function creerHote({ nom, reprendre }, maj) {
  let S = reprendre ? lire() : null;
  if (S) S.joueurs.forEach(j => { j.enLigne = j.local || j.pid === S.hote; });
  else {
    S = M.nouvelEtat(nouveauCode());
    try { S.utilisees = JSON.parse(localStorage.getItem('uc.utilisees')) || []; } catch {}
    S.hote = nom ? M.ajouter(S, { nom }).pid : null;
  }
  const liens = new Map(); let reseau = 'attente';
  // Si l'hôte est un simple écran, le premier joueur connecté peut aussi faire avancer la partie.
  const chef = pid => pid === S.hote || (S.hote == null && S.joueurs.find(j => j.enLigne && !j.local)?.pid === pid);
  const vueHote = () => ({
    ...M.vue(S, S.hote, true), hote: true, reseau, hotePid: S.hote, reglages: S.reglages,
    locaux: S.joueurs.filter(j => j.local).map(j => { const v = M.vue(S, j.pid); return { pid: j.pid, carte: v.carte, monVote: v.monVote }; }),
  });
  const diffuser = () => {
    try { localStorage.setItem(CLE, JSON.stringify({ quand: Date.now(), S })); localStorage.setItem('uc.utilisees', JSON.stringify(S.utilisees)); } catch {}
    for (const [c, pid] of liens) if (c.open) c.send({ t: 'vue', v: M.vue(S, pid, chef(pid)) });
    maj(vueHote());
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
      else if (m.t === 'agir') M.agir(S, pid, m.a, chef(pid), PAIRES);
      diffuser();
    },
  });
  diffuser();
  return {
    agir(a, pid = S.hote) { M.agir(S, pid, a, true, PAIRES); diffuser(); },
    regler(r) { Object.assign(S.reglages, r); diffuser(); },
    ajouterLocal(n) { M.ajouter(S, { nom: n, local: true }); diffuser(); },
    jouer(n) { if (S.hote != null) { M.retirer(S, S.hote); S.hote = null; } else S.hote = M.ajouter(S, { nom: n })?.pid ?? null; diffuser(); },
    retirer(pid) { for (const [c, p] of liens) if (p === pid) { c.send({ t: 'fin', raison: 'L’hôte t’a retiré de la partie.' }); liens.delete(c); setTimeout(() => c.close(), 500); } M.retirer(S, pid); diffuser(); },
    fermer() { for (const c of liens.keys()) c.send({ t: 'fin', raison: 'L’hôte a fermé la partie.' }); liens.clear(); localStorage.removeItem(CLE); setTimeout(() => net.fermer(), 400); },
  };
}
