// Connexion directe entre appareils (WebRTC). Le serveur public PeerJS ne sert qu'à la mise en relation.
const PREFIXE = 'uc-animes-7f3-';
const OPTIONS = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] } };
const SILENCE = 12000;

// Un message WebRTC est limité à 16 Ko : au-delà (photos, longues listes), on l'envoie en morceaux.
const MORCEAU = 4000; let numero = 0;
export function poster(c, m) {
  const s = JSON.stringify(m); if (s.length <= MORCEAU) return c.send(m);
  const id = ++numero, n = Math.ceil(s.length / MORCEAU);
  for (let i = 0; i < n; i++) c.send({ t: '_', id, i, n, d: s.slice(i * MORCEAU, (i + 1) * MORCEAU) });
}
const recoller = suite => { let id = null, bouts = []; return m => {
  if (m?.t !== '_') return suite(m);
  if (m.id !== id) { id = m.id; bouts = []; }
  if (m.i !== bouts.length || m.n > 60) return; // l'ordre est garanti par la connexion
  bouts.push(String(m.d)); if (bouts.length === m.n) { const s = bouts.join(''); id = null; try { m = JSON.parse(s); } catch { return; } suite(m); }
}; };

export function heberger(code, { message, coupure, etat }) {
  const vus = new Map(); let peer, fini = false, minuteur;
  const ouvrir = () => {
    if (fini) return;
    peer = new Peer(PREFIXE + code, OPTIONS);
    peer.on('open', () => etat('ok'));
    peer.on('connection', c => {
      c.on('open', () => vus.set(c, Date.now()));
      const lire = recoller(m => { if (m && typeof m === 'object') message(c, m); });
      c.on('data', m => { if (!vus.has(c)) return; vus.set(c, Date.now()); if (m?.t === 'ping') c.send({ t: 'pong' }); else lire(m); });
      c.on('close', () => perdre(c)); c.on('error', () => perdre(c));
    });
    // Les liaisons déjà ouvertes survivent à une coupure du serveur de mise en relation.
    peer.on('disconnected', () => { if (!fini && !peer.destroyed) { etat('attente'); relancer(() => peer.destroyed ? ouvrir() : peer.reconnect()); } });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { etat('attente'); peer.destroy(); relancer(ouvrir); } // identifiant encore pris juste après un rechargement
      else if (e.type === 'browser-incompatible') etat('incompatible');
      else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { etat('attente'); if (peer.destroyed) relancer(ouvrir); }
    });
  };
  const relancer = f => { clearTimeout(minuteur); minuteur = setTimeout(() => !fini && f(), 2000); };
  const perdre = c => { if (vus.delete(c)) coupure(c); };
  const garde = setInterval(() => { for (const [c, t] of vus) if (Date.now() - t > SILENCE) { perdre(c); c.close(); } }, 3000);
  ouvrir();
  addEventListener('pagehide', () => peer?.destroy());
  return { fermer() { fini = true; clearInterval(garde); clearTimeout(minuteur); peer?.destroy(); } };
}

export function rejoindre(code, bonjour, { message, etat }) {
  let peer, conn, fini = false, dernier = 0, essais = 0, deja = false, minuteur, limite;
  const relancer = () => { clearTimeout(minuteur); clearTimeout(limite); if (!fini) minuteur = setTimeout(ouvrir, Math.min(800 + essais * 600, 4000)); };
  const ouvrir = () => {
    if (fini) return;
    essais++; dernier = 0; const p = peer, moi = peer = new Peer(OPTIONS); p?.destroy();
    const rate = raison => { if (moi !== peer || fini) return; etat(raison, { essais, deja }); relancer(); };
    limite = setTimeout(() => rate('injoignable'), 10000);
    peer.on('error', e => rate(e.type === 'peer-unavailable' ? 'absente' : e.type === 'browser-incompatible' ? 'incompatible' : 'injoignable'));
    peer.on('open', () => {
      if (moi !== peer) return;
      const c = conn = moi.connect(PREFIXE + code, { serialization: 'json', reliable: true });
      c.on('open', () => { if (moi !== peer) return; clearTimeout(limite); essais = 0; deja = true; dernier = Date.now(); poster(c, bonjour()); etat('ok', {}); });
      const lire = recoller(message);
      c.on('data', m => { if (moi !== peer) return; dernier = Date.now(); if (m?.t !== 'pong') lire(m); });
      c.on('close', () => rate('coupure'));
    });
  };
  const envoyer = m => { if (conn?.open) { poster(conn, m); return true; } return false; };
  const battement = setInterval(() => {
    if (!dernier || fini) return;
    if (Date.now() - dernier > SILENCE) { dernier = 0; etat('coupure', { essais, deja }); relancer(); } else envoyer({ t: 'ping' });
  }, 3000);
  const reveil = () => { if (document.visibilityState === 'visible' && !fini) envoyer({ t: 'ping' }); };
  document.addEventListener('visibilitychange', reveil);
  ouvrir();
  return { envoyer, fermer() { fini = true; clearInterval(battement); clearTimeout(minuteur); clearTimeout(limite); document.removeEventListener('visibilitychange', reveil); setTimeout(() => peer?.destroy(), 200); } };
}
