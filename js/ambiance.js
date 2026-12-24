// L'ambiance : une seule teinte pour tout l'écran, et une trame de manga en fond.
// Règle : la teinte ne vient que d'informations publiques, jamais de la carte du joueur.
export const TEINTES = [212, 338, 150, 28, 265, 188, 4, 46, 295, 232];
const racine = document.documentElement;
let h = 265;
export function teinter(cible, s = 80) {
  h += ((cible - h) % 360 + 540) % 360 - 180; // par le plus court chemin autour du cercle
  racine.style.setProperty('--h', h.toFixed(1)); racine.style.setProperty('--s', s + '%');
}

// Trame de manga : des points qui rapetissent vers le haut. Dessinée une fois, colorée par le CSS.
export function trame(el) {
  let large = 0;
  const dessiner = () => {
    if (innerWidth === large) return; large = innerWidth; // la barre d'adresse mobile change la hauteur : on ignore
    const pas = 15, w = Math.ceil(innerWidth / 2 / pas) * pas * 2, H = Math.min(560, Math.round(innerHeight * .62)), r = Math.min(2, devicePixelRatio || 1);
    const c = document.createElement('canvas'); c.width = w * r; c.height = H * r;
    const g = c.getContext('2d'); g.scale(r, r);
    for (let y = 0, l = 0; y <= H + pas; y += pas / 2, l++) for (let x = l % 2 ? pas / 2 : 0; x <= w; x += pas) {
      const k = y / H, d = Math.max(0, k * 1.15 - .15 - .22 * Math.sin(x / w * Math.PI)) * pas * .56;
      if (d > .35) { g.beginPath(); g.arc(x, y, d, 0, 7); g.fill(); }
    }
    const u = `url(${c.toDataURL()})`; el.style.height = H + 'px'; el.style.webkitMaskImage = el.style.maskImage = u; el.style.webkitMaskSize = el.style.maskSize = `${w}px ${H}px`;
  };
  dessiner(); addEventListener('resize', dessiner);
}
