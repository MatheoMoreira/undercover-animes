import { html, render, useState, useEffect, useRef } from '../vendor/preact-htm.mjs';
import qrcode from '../vendor/qrcode.mjs';
import PAIRES from './paires.js';
import { creerHote, partieGardee } from './hote.js';
import { rejoindre } from './reseau.js';
import { MIN, POINTS, maxImposteurs } from './moteur.js';

/* ---------- État global et rendu ---------- */
const racine = document.getElementById('app');
const E = { mode: 'accueil', v: null, lien: null, erreur: '' };
let hote = null, invite = null, cle = '', transition = null;
const session = { lire: () => { try { return JSON.parse(sessionStorage.getItem('uc.mode')); } catch { return null; } }, ecrire: x => x ? sessionStorage.setItem('uc.mode', JSON.stringify(x)) : sessionStorage.removeItem('uc.mode') };
const nomGarde = () => localStorage.getItem('uc.nom') || '';
const calme = matchMedia('(prefers-reduced-motion: reduce)');

// Un écran différent : fondu enchaîné. Le même écran : simple mise à jour, sans animation.
function dessiner() {
  const v = E.v, k = [E.mode, v?.phase, v?.manche, v?.partie, v?.candidats?.join()].join('|');
  const faire = () => render(html`<${App} />`, racine);
  if (k !== cle && cle && document.startViewTransition && !calme.matches && document.visibilityState === 'visible') {
    cle = k; transition?.skipTransition();
    const t = transition = document.startViewTransition(() => { faire(); scrollTo(0, 0); });
    t.ready.catch(() => {}); t.finished.catch(() => {}).then(() => { if (transition === t) transition = null; });
  } else { cle = k; faire(); }
}
const aller = x => { Object.assign(E, x); dessiner(); };

function demarrerHote(o) { session.ecrire({ role: 'hote' }); hote = creerHote(o, v => { aller({ mode: 'jeu', v, erreur: '' }); veiller(); }); }

// Un jeton par onglet : il permet de retrouver sa place après une coupure ou un rechargement.
async function jeton(code) {
  const neuf = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const prendre = t => !navigator.locks ? Promise.resolve(true) : new Promise(ok => navigator.locks.request('uc-' + t, { ifAvailable: true }, l => { ok(!!l); return l && new Promise(() => {}); }));
  const cleJ = 'uc.jeton.' + code;
  let t = sessionStorage.getItem(cleJ) || localStorage.getItem(cleJ) || neuf();
  if (!await prendre(t)) { t = neuf(); prendre(t); }
  sessionStorage.setItem(cleJ, t); localStorage.setItem(cleJ, t);
  return t;
}
async function demarrerInvite(code, nom) {
  session.ecrire({ role: 'invite', code });
  aller({ mode: 'connexion', v: null, code, lien: null, erreur: '' });
  const t = await jeton(code);
  invite = rejoindre(code, () => ({ t: 'bonjour', jeton: t, nom }), {
    message(m) { if (m?.t === 'vue') { const avant = E.v?.parle; aller({ mode: 'jeu', v: m.v }); if (m.v.parle === m.v.pid && avant !== m.v.pid) navigator.vibrate?.(60); veiller(); } else if (m?.t === 'fin') accueil(m.raison); },
    etat: (e, i) => aller({ lien: e === 'ok' ? null : { e, ...i } }),
  });
}
function accueil(erreur = '') { invite?.fermer(); invite = hote = null; session.ecrire(null); if (location.hash) history.replaceState(null, '', location.pathname); aller({ mode: 'accueil', v: null, lien: null, erreur }); }
function quitter() { if (hote) hote.fermer(); else invite?.envoyer({ t: 'partir' }); accueil(); }
const agir = (a, pid) => hote ? hote.agir(a, pid) : invite?.envoyer({ t: 'agir', a });

let verrou = null;
async function veiller() { if (verrou || document.visibilityState !== 'visible' || !navigator.wakeLock) return; verrou = 'demande'; try { verrou = await navigator.wakeLock.request('screen'); verrou.onrelease = () => { verrou = null; }; } catch { verrou = null; } }
document.addEventListener('visibilitychange', () => { if (E.mode === 'jeu') veiller(); });

/* ---------- Éléments communs ---------- */
const ROLE = { civil: 'Civil', undercover: 'Undercover', blanc: 'Mr. White' };
const Avatar = ({ j, t = '' }) => html`<span class="avatar ${t}" data-teinte=${j.teinte} aria-hidden="true">${[...j.nom][0].toUpperCase()}</span>`;
const Bouton = ({ secondaire, ...p }) => html`<button type="button" class="bouton ${secondaire ? 'secondaire' : ''}" ...${p} />`;
const Interrupteur = ({ actif, onChange, children }) => html`<label class="ligne"><span>${children}</span><input type="checkbox" role="switch" checked=${actif} onChange=${e => onChange(e.target.checked)} /></label>`;
const de = n => /^[aeiouyhàâéèêëîïôöûü]/i.test(n) ? `d’${n}` : `de ${n}`;

function Contenu({ c }) {
  const [casse, setCasse] = useState(false);
  if (c.blanc) return html`<div class="face blanche"><strong>Mr. White</strong><p>Tu n’as pas de mot. Écoute les autres et fais semblant.</p></div>`;
  const image = c.img && !casse;
  return html`<div class="face ${image ? 'imagee' : ''}">
    ${image && html`<img src=${c.img} alt="" draggable=${false} referrerpolicy="no-referrer" onError=${() => setCasse(true)} />`}
    <div class="mot"><strong class=${c.n.length > 16 ? 'long' : ''}>${c.n}</strong>${c.s && html`<span>${c.s}</span>`}</div></div>`;
}

// Le mot n'apparaît que tant qu'on appuie. Le cache est identique pour tous : rien ne trahit Mr. White.
function Carte({ c, petite, nom, onVu }) {
  const [vu, setVu] = useState(false);
  const montrer = e => { if (e.button) return; e.preventDefault?.(); e.currentTarget.setPointerCapture?.(e.pointerId); setVu(true); onVu?.(); };
  const cacher = () => setVu(false);
  useEffect(() => { addEventListener('blur', cacher); return () => removeEventListener('blur', cacher); }, []);
  const clavier = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { setVu(true); onVu?.(); } } };
  return html`<button type="button" class="carte ${petite ? 'petite' : ''} ${vu ? 'vue' : ''}" aria-label="Maintenir pour voir ${nom ? 'le mot ' + de(nom) : 'ton mot'}"
    onPointerDown=${montrer} onPointerUp=${cacher} onPointerCancel=${cacher} onLostPointerCapture=${cacher} onContextMenu=${e => e.preventDefault()} onKeyDown=${clavier} onKeyUp=${cacher} onBlur=${cacher}>
    <div class="dessous" aria-hidden=${!vu}><${Contenu} c=${c} /></div>
    <div class="cache"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg><span>${petite ? (nom ? `Mot ${de(nom)}` : 'Revoir mon mot') : 'Maintenir pour voir'}</span></div>
  </button>`;
}

function Dialogue({ ouvert, fermer, children, titre }) {
  const r = useRef();
  useEffect(() => { if (ouvert) r.current.showModal(); else r.current.close(); }, [ouvert]);
  return html`<dialog ref=${r} aria-label=${titre} onClose=${fermer} onClick=${e => e.target === r.current && fermer()}><div class="dialogue">${children}</div></dialog>`;
}
const Regles = p => html`<${Dialogue} titre="Règles du jeu" ...${p}><h2>Comment jouer</h2>
  <p>Tout le monde reçoit le même mot, sauf les <b>Undercover</b> qui en ont un très proche, et <b>Mr. White</b> qui n’en a aucun. Personne ne sait s’il est Civil ou Undercover.</p>
  <ol><li>Chacun donne à voix haute un indice sur son mot, sans être trop précis.</li><li>On débat, puis on vote sur son téléphone.</li><li>Le plus cité sort et son rôle est révélé. En cas d’égalité, on revote entre eux.</li><li>Mr. White éliminé a un essai pour deviner le mot des Civils.</li></ol>
  <p>Les Civils gagnent quand tous les imposteurs sont sortis. Les imposteurs gagnent dès qu’il ne reste qu’un Civil.</p>
  <p class="discret">Points : Civil ${POINTS.civil}, Mr. White ${POINTS.blanc}, Undercover ${POINTS.undercover}.</p>
  <${Bouton} onClick=${p.fermer}>Compris<//><//>`;

/* ---------- Accueil ---------- */
const melange = PAIRES.filter(p => p.c === 'perso' && p.l === 1).flatMap(p => p.w).filter(w => w.img).sort(() => Math.random() - .5).slice(0, 3);
function Accueil() {
  const lien = (location.hash.match(/^#([A-Za-z]{4})$/) || [])[1]?.toUpperCase();
  const [nom, setNom] = useState(nomGarde()), [code, setCode] = useState(lien || ''), [regles, setRegles] = useState(false);
  const gardee = !lien && partieGardee(), n = nom.trim();
  const garder = () => localStorage.setItem('uc.nom', n);
  const entrer = e => { e.preventDefault(); if (!n || code.length !== 4) return; garder(); demarrerInvite(code, n); };
  return html`<main class="ecran accueil">
    <div class="eventail" aria-hidden="true">${melange.map(w => html`<img src=${w.img} alt="" referrerpolicy="no-referrer" onError=${e => e.target.classList.add('absente')} />`)}</div>
    <header><h1>Undercover</h1><p>${lien ? `Tu rejoins la partie ${lien}` : 'Édition animés'}</p></header>
    ${E.erreur && html`<p class="alerte" role="alert">${E.erreur}</p>`}
    <form onSubmit=${entrer}>
      <label class="champ"><span>Ton pseudo</span><input value=${nom} onInput=${e => setNom(e.target.value)} maxlength="14" autocomplete="nickname" enterkeyhint="go" placeholder="Pseudo" /></label>
      ${!lien && html`<label class="champ"><span>Code de la partie</span><input class="code" value=${code} onInput=${e => { const x = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); e.target.value = x; setCode(x); }} autocomplete="off" autocapitalize="characters" spellcheck=${false} placeholder="ABCD" /></label>`}
      <button class="bouton" disabled=${!n || code.length !== 4}>Rejoindre</button>
    </form>
    ${lien ? html`<button class="lien" onClick=${() => accueil()}>Ce n’est pas la bonne partie</button>` : html`
      <${Bouton} secondaire disabled=${!n} onClick=${() => { garder(); demarrerHote({ nom: n }); }}>Créer une partie<//>
      ${gardee && html`<button class="lien" onClick=${() => demarrerHote({ reprendre: true })}>Reprendre la partie ${gardee}</button>`}`}
    <button class="lien discret" onClick=${() => setRegles(true)}>Règles du jeu</button>
    <${Regles} ouvert=${regles} fermer=${() => setRegles(false)} />
  </main>`;
}

const RAISON = {
  absente: ['Partie introuvable', 'Vérifie le code et que la page de l’hôte est bien ouverte. On réessaie tout seul.'],
  injoignable: ['Connexion difficile', 'Vérifie que tu es sur le même Wi-Fi que l’hôte, sans VPN, et accepte l’accès au réseau local si le navigateur le demande.'],
  coupure: ['Connexion perdue', 'On te reconnecte, ta place est gardée.'],
  incompatible: ['Navigateur non pris en charge', 'Ouvre le lien dans Safari ou Chrome.'],
};
const Connexion = () => { const [t, d] = RAISON[E.lien?.e] || ['Connexion…', `Partie ${E.code}`];
  return html`<main class="ecran centre"><div class="attente" aria-hidden="true"></div><h1 role="status">${t}</h1><p>${d}</p><button class="lien" onClick=${() => accueil()}>Annuler</button></main>`; };

/* ---------- Salon ---------- */
function QR({ texte }) {
  const q = qrcode(0, 'M'); q.addData(texte); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return html`<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code pour rejoindre" shape-rendering="crispEdges"><path d=${d} /></svg>`;
}
const Pas = ({ nom, val, min, max, set }) => html`<div class="ligne"><span>${nom}</span><span class="pas"><button aria-label="Moins : ${nom}" disabled=${val <= min} onClick=${() => set(val - 1)}>−</button><output>${val}</output><button aria-label="Plus : ${nom}" disabled=${val >= max} onClick=${() => set(val + 1)}>+</button></span></div>`;
const CATS = { perso: 'Personnages', titre: 'Titres', univers: 'Univers' };

function Joueurs({ v, etat, onRetirer }) {
  return html`<ul class="joueurs">${v.joueurs.map(j => html`<li key=${j.pid} class=${!j.enLigne ? 'absent' : ''}><${Avatar} j=${j} /><span class="nom">${j.nom}${j.pid === v.pid && html`<small> toi</small>`}</span>
    <span class="etat">${!j.enLigne ? 'hors ligne' : etat ? etat(j) : j.local ? 'sans téléphone' : ''}</span>
    ${onRetirer && j.pid !== v.hotePid && html`<button class="retirer" aria-label="Retirer ${j.nom}" onClick=${() => onRetirer(j)}>×</button>`}</li>`)}</ul>`;
}

function Salon({ v }) {
  const r = v.reglages, n = v.joueurs.length, max = maxImposteurs(Math.max(n, MIN)), [local, setLocal] = useState('');
  const url = `${location.origin}${location.pathname}#${v.code}`, seul = /^(localhost|127\.|\[::1)/.test(location.host);
  const [copie, setCopie] = useState(false);
  const partager = async () => { try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); setCopie(true); setTimeout(() => setCopie(false), 1800); } } catch {} };
  const manque = MIN - n;
  const lancer = v.chef && html`<div class="actions"><${Bouton} disabled=${manque > 0 || (r && !r.cats.length)} onClick=${() => agir({ t: 'lancer' })}>${manque > 0 ? `Encore ${manque} joueur${manque > 1 ? 's' : ''}` : 'Lancer la partie'}<//></div>`;
  const total = v.roles && html`<p class="discret">${v.roles.uc} Undercover${v.roles.mw ? `, ${v.roles.mw} Mr. White` : ''}</p>`;
  if (!v.hote) return html`<main class="ecran"><header><h1>Tu es dans la partie</h1><p>${v.chef ? 'Lance quand tout le monde est là.' : 'L’hôte va bientôt lancer.'}</p></header><${Joueurs} v=${v} etat=${j => j.score ? `${j.score} pts` : ''} />${total}${lancer}</main>`;
  return html`<main class="ecran salon">
    <section class="invitation"><p>Scanne pour rejoindre</p><${QR} texte=${url} /><div class="grandcode" aria-label="Code ${v.code}">${v.code}</div>
      <button class="lien" onClick=${partager}>${copie ? 'Lien copié' : 'Partager le lien'}</button>
      ${seul && html`<p class="alerte">Adresse locale : les téléphones ne peuvent pas l’ouvrir. Utilise la version en ligne.</p>`}
      ${v.reseau !== 'ok' && html`<p class="discret" role="status">${v.reseau === 'incompatible' ? RAISON.incompatible.join('. ') : 'Ouverture de la partie…'}</p>`}</section>
    <section class="preparation">
      <h2>Joueurs <span class="discret">${n}</span></h2>
      <${Joueurs} v=${v} etat=${j => j.score ? `${j.score} pts` : j.local ? 'sans téléphone' : ''} onRetirer=${j => hote.retirer(j.pid)} />
      <form class="ajout" onSubmit=${e => { e.preventDefault(); if (local.trim()) { hote.ajouterLocal(local); setLocal(''); } }}><input aria-label="Nom d’un joueur sans téléphone" placeholder="Ajouter quelqu’un sans téléphone" value=${local} onInput=${e => setLocal(e.target.value)} maxlength="14" /><button class="lien" disabled=${!local.trim()}>Ajouter</button></form>
      <h2>Réglages</h2>
      <div class="groupe">
        <${Interrupteur} actif=${v.hotePid != null} onChange=${() => hote.jouer(nomGarde())}>Je joue aussi sur cet appareil<//>
        <${Interrupteur} actif=${r.auto} onChange=${auto => hote.regler(auto ? { auto } : { auto, ...v.roles })}>Rôles automatiques<//>
        ${!r.auto && html`<${Pas} nom="Undercover" val=${v.roles.uc} min=${v.roles.mw ? 0 : 1} max=${max - v.roles.mw} set=${uc => hote.regler({ ...v.roles, uc })} /><${Pas} nom="Mr. White" val=${v.roles.mw} min=${v.roles.uc ? 0 : 1} max=${max - v.roles.uc} set=${mw => hote.regler({ ...v.roles, mw })} />`}
        <${Interrupteur} actif=${r.tout} onChange=${tout => hote.regler({ tout })}>Ajouter les paires pour vrais fans<//>
        <div class="ligne cats">${Object.entries(CATS).map(([k, t]) => html`<label class="puce"><input type="checkbox" checked=${r.cats.includes(k)} onChange=${e => hote.regler({ cats: e.target.checked ? [...r.cats, k] : r.cats.filter(x => x !== k) })} /><span>${t}</span></label>`)}</div>
      </div>${r.cats.length ? total : html`<p class="alerte">Choisis au moins une catégorie.</p>`}${lancer}
    </section></main>`;
}

/* ---------- Partie ---------- */
const Forcer = ({ children }) => html`<button class="lien discret" onClick=${() => agir({ t: 'forcer' })}>${children}</button>`;
// Les personnes gérées par cet appareil : soi, puis les joueurs sans téléphone.
const geres = v => [...(v.pid != null ? [{ pid: v.pid, carte: v.carte, monVote: v.monVote }] : []), ...(v.locaux || [])].map(g => ({ ...g, j: v.joueurs.find(j => j.pid === g.pid) })).filter(g => g.j?.enJeu && g.j.vivant);

function Passage({ j, children }) {
  const [ok, setOk] = useState(!j.local);
  if (ok) return children;
  return html`<div class="passage"><${Avatar} j=${j} t="grand" /><h1>Passe l’appareil à ${j.nom}</h1><${Bouton} onClick=${() => setOk(true)}>C’est moi<//></div>`;
}
function Decouvrir({ g }) {
  const [vu, setVu] = useState(false);
  return html`<header><h1>${g.j.local ? g.j.nom : 'Ta carte'}</h1><p>Garde l’écran pour toi.</p></header><${Carte} c=${g.carte} onVu=${() => setVu(true)} />
    <div class="actions"><${Bouton} disabled=${!vu} onClick=${() => agir({ t: 'vu' }, g.pid)}>C’est mémorisé<//></div>`;
}
function Cartes({ v }) {
  const g = geres(v).find(g => !g.j.vu), reste = v.joueurs.filter(j => j.enJeu && j.vivant && !j.vu);
  if (g) return html`<main class="ecran" key=${g.pid}><${Passage} j=${g.j}><${Decouvrir} g=${g} /><//></main>`;
  return html`<main class="ecran"><header><h1>Découvrez vos cartes</h1><p role="status">On attend encore ${reste.length} joueur${reste.length > 1 ? 's' : ''}.</p></header>
    <${Joueurs} v=${v} etat=${j => !j.enJeu ? 'prochaine partie' : j.vu ? 'prêt' : 'regarde sa carte'} />${v.chef && html`<${Forcer}>Commencer sans attendre<//>`}</main>`;
}

const Rappel = ({ v, j }) => { const g = geres(v).find(g => j?.local ? g.pid === j.pid : g.pid === v.pid); return g?.carte && html`<${Carte} key=${g.pid} petite c=${g.carte} nom=${g.j.local ? g.j.nom : ''} />`; };

function Indices({ v }) {
  const j = v.joueurs.find(x => x.pid === v.parle), moi = v.parle === v.pid;
  return html`<main class="ecran indices">
    <div class="orateur" key=${v.parle}><${Avatar} j=${j} t="geant" /><h1 role="status">${moi ? 'À toi de parler' : `Au tour ${de(j.nom)}`}</h1><p>${moi ? 'Un mot ou une courte phrase, à voix haute.' : 'Écoute bien son indice.'}</p></div>
    <ol class="ordre" aria-label="Ordre de parole">${v.file.map((p, i) => { const x = v.joueurs.find(y => y.pid === p); return html`<li key=${p} class=${i < v.tour ? 'passe' : i === v.tour ? 'actif' : ''} title=${x.nom}><${Avatar} j=${x} /><span>${x.nom}</span></li>`; })}</ol>
    <${Rappel} v=${v} j=${j} />
    <div class="actions">${moi || j.local && v.hote ? html`<${Bouton} onClick=${() => agir({ t: 'indice', tour: v.tour })}>Indice donné<//>` : v.chef && html`<button class="lien discret" onClick=${() => agir({ t: 'indice', tour: v.tour })}>Passer au suivant</button>`}</div></main>`;
}

function Choix({ v, g }) {
  const [c, setC] = useState(null);
  const options = v.joueurs.filter(j => j.enJeu && j.vivant && j.pid !== g.pid && (!v.candidats || v.candidats.includes(j.pid)));
  const valable = options.some(j => j.pid === c);
  return html`<header><h1>${v.candidats ? 'Égalité, on revote' : 'Qui est l’imposteur ?'}</h1><p>${g.j.local ? `Vote ${de(g.j.nom)}.` : 'Débattez à voix haute, puis votez.'}</p></header>
    <div class="choix" role="radiogroup" aria-label="Joueurs">${options.map(j => html`<button key=${j.pid} role="radio" aria-checked=${c === j.pid} onClick=${() => setC(j.pid)}><${Avatar} j=${j} /><span class="nom">${j.nom}</span><i aria-hidden="true"></i></button>`)}</div>
    ${!g.j.local && html`<${Rappel} v=${v} />`}
    <div class="actions"><${Bouton} disabled=${!valable} onClick=${() => agir({ t: 'vote', pour: c }, g.pid)}>${valable ? `Voter contre ${options.find(j => j.pid === c).nom}` : 'Choisis quelqu’un'}<//></div>`;
}
function Vote({ v }) {
  const g = geres(v).find(g => !g.j.aVote), reste = v.joueurs.filter(j => j.enJeu && j.vivant && !j.aVote).length;
  if (g) return html`<main class="ecran" key=${g.pid}><${Passage} j=${g.j}><${Choix} v=${v} g=${g} /><//></main>`;
  return html`<main class="ecran"><header><h1>${v.candidats ? 'Égalité, on revote' : 'Place au vote'}</h1><p role="status">Encore ${reste} vote${reste > 1 ? 's' : ''}.${v.candidats ? ` Entre ${v.candidats.map(p => v.joueurs.find(j => j.pid === p)?.nom).join(' et ')}.` : ''}</p></header>
    <${Joueurs} v=${v} etat=${j => !j.enJeu ? 'prochaine partie' : !j.vivant ? 'éliminé' : j.aVote ? 'a voté' : 'réfléchit'} />${v.chef && html`<${Forcer}>Clore le vote<//>`}</main>`;
}

function Deviner({ j, pid }) {
  const [mot, setMot] = useState('');
  return html`<form class="deviner" onSubmit=${e => { e.preventDefault(); if (mot.trim()) agir({ t: 'deviner', mot }, pid); }}><label class="champ"><span>${j.local ? `${j.nom}, quel` : 'Quel'} était le mot des Civils ?</span><input value=${mot} onInput=${e => setMot(e.target.value)} maxlength="40" autocomplete="off" autofocus placeholder="Un seul essai" /></label><button class="bouton" disabled=${!mot.trim()}>Valider</button></form>`;
}
function Sortie({ v }) {
  const s = v.sortie, j = v.joueurs.find(x => x.pid === s.pid), attend = s.role === 'blanc' && !s.essai;
  const devine = attend && (s.pid === v.pid || j?.local && v.hote);
  const voix = v.joueurs.map(x => ({ x, n: s.detail.filter(d => d[1] === x.pid).map(d => v.joueurs.find(y => y.pid === d[0])?.nom).filter(Boolean) })).filter(o => o.n.length).sort((a, b) => b.n.length - a.n.length);
  return html`<main class="ecran sortie">
    ${j ? html`<div class="orateur"><${Avatar} j=${j} t="geant" /><p>${j.nom} était</p><h1 class="revele" data-role=${s.role}>${ROLE[s.role]}</h1></div>` : html`<header><h1>Personne ne sort</h1><p>${s.pid ? 'Le joueur a quitté la partie.' : 'Pas de majorité, on refait un tour d’indices.'}</p></header>`}
    ${devine ? html`<${Deviner} j=${j} pid=${s.pid} />` : attend && html`<p role="status">${j?.nom} tente de deviner le mot…</p>`}
    ${s.essai && html`<p role="status">${s.essai.mot ? `Proposition : « ${s.essai.mot} ». Raté.` : 'Pas de proposition.'}</p>`}
    ${!devine && html`<ul class="voix">${voix.map(o => html`<li key=${o.x.pid}><${Avatar} j=${o.x} /><span class="nom">${o.x.nom}<small>${o.n.join(', ')}</small></span><b>${o.n.length}</b></li>`)}</ul>`}
    ${v.chef && !devine && html`<div class="actions">${attend ? html`<button class="lien discret" onClick=${() => agir({ t: 'deviner', passer: true })}>Passer son essai</button>` : html`<${Bouton} onClick=${() => agir({ t: 'continuer' })}>Continuer<//>`}</div>`}</main>`;
}

const VICTOIRE = { civil: 'Les Civils gagnent', imposteurs: 'Les imposteurs gagnent', blanc: 'Mr. White gagne' };
function Fin({ v }) {
  const classement = [...v.joueurs].sort((a, b) => b.score - a.score);
  return html`<main class="ecran fin"><header><h1>${VICTOIRE[v.gagnant]}</h1>${v.gagnant === 'blanc' && html`<p>Il a deviné le mot des Civils.</p>`}</header>
    <div class="duo">${['civil', 'undercover'].map(r => html`<figure><div class="carte vue fixe"><div class="dessous"><${Contenu} c=${v.paire[r]} /></div></div><figcaption data-role=${r}>${r === 'civil' ? 'Civils' : 'Undercover'}</figcaption></figure>`)}</div>
    <ol class="joueurs">${classement.map(j => html`<li key=${j.pid}><${Avatar} j=${j} /><span class="nom">${j.nom}${j.role && html`<small data-role=${j.role}> ${ROLE[j.role]}</small>`}</span><span class="gain">${j.gain ? `+${j.gain}` : ''}</span><b>${j.score}</b></li>`)}</ol>
    ${v.chef ? html`<div class="actions"><${Bouton} disabled=${v.joueurs.length < MIN} onClick=${() => agir({ t: 'lancer' })}>Rejouer<//><button class="lien" onClick=${() => agir({ t: 'salon' })}>Retour au salon</button></div>` : html`<p class="discret">L’hôte peut relancer une partie.</p>`}</main>`;
}

const ECRANS = { salon: Salon, cartes: Cartes, indices: Indices, vote: Vote, sortie: Sortie, fin: Fin };
function Jeu() {
  const v = E.v, [regles, setRegles] = useState(false), [part, setPart] = useState(false), Ecran = ECRANS[v.phase];
  const enPartie = v.phase !== 'salon' && v.phase !== 'fin', moi = v.joueurs.find(j => j.pid === v.pid);
  return html`<nav class="barre"><span>${v.phase === 'salon' ? 'Undercover' : v.code}</span><span class="discret">${enPartie ? `Manche ${v.manche}` : ''}</span><span class="droite"><button class="lien" onClick=${() => setRegles(true)}>Règles</button><button class="lien" onClick=${() => setPart(true)}>Quitter</button></span></nav>
    ${E.lien && html`<p class="bandeau" role="status">${(RAISON[E.lien.e] || RAISON.coupure).join('. ')}</p>`}
    ${enPartie && moi && !moi.vivant && !(v.sortie?.pid === v.pid) && html`<p class="bandeau neutre">${moi.enJeu ? 'Tu es éliminé. Regarde la suite sans rien dire.' : 'Partie en cours, tu joueras à la prochaine.'}</p>`}
    <${Ecran} key=${v.phase + v.manche + v.partie + (v.candidats || '')} v=${v} />
    <${Regles} ouvert=${regles} fermer=${() => setRegles(false)} />
    <${Dialogue} titre="Quitter" ouvert=${part} fermer=${() => setPart(false)}><h2>${v.hote ? 'Fermer la partie ?' : 'Quitter la partie ?'}</h2><p>${v.hote ? 'Elle s’arrêtera pour tout le monde.' : 'Ta place et tes points seront perdus.'}</p><${Bouton} onClick=${quitter}>${v.hote ? 'Fermer la partie' : 'Quitter'}<//><${Bouton} secondaire autofocus onClick=${() => setPart(false)}>Rester<//><//>`;
}
function App() { return E.mode === 'jeu' ? html`<${Jeu} />` : E.mode === 'connexion' ? html`<${Connexion} />` : html`<${Accueil} />`; }

/* ---------- Départ ---------- */
const s = session.lire(), lienCode = (location.hash.match(/^#([A-Za-z]{4})$/) || [])[1]?.toUpperCase();
if (s?.role === 'hote' && partieGardee()) demarrerHote({ reprendre: true });
else if (s?.role === 'invite' && nomGarde() && (!lienCode || lienCode === s.code)) demarrerInvite(s.code, nomGarde());
else dessiner();
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
addEventListener('hashchange', () => { if (E.mode === 'accueil') location.reload(); });
