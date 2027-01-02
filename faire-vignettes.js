/* Les photos en 3D des circuits fournis (vignettes/*.webp), montrées dans la fenêtre Circuits. Demande Playwright et Chromium.
   node faire-vignettes.js              les photos qui manquent, après l'ajout d'un circuit
   node faire-vignettes.js "Le huit"    refait celles de ces circuits
   node faire-vignettes.js --tout       refait tout */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), args = process.argv.slice(2), tout = args.includes('--tout');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg' }, L = 800, H = 486;
/* Dans la page : charge le circuit en cliquant sur sa carte, puis le cadre de trois quarts, du côté où il remplit le mieux l'image. */
function photo([id, L, H, reel]) {
  const { scene, E } = window.__etat(), carte = document.querySelector(`[data-photo="${id}"]`); carte.closest('button').click(); scene.taille(L, H); scene.montrerStade(false); scene.sansVoitures();
  if (reel) { const [a, b, c, d] = scene.bornes(scene.p), k = Math.min(1, 450 / Math.max(c - a, d - b)); scene.piste(Sim.creerPiste(E.points.map(([x, z, ...q]) => [x * k, z * k, ...q]), E.largeur, E.sauts, E)); } // un vrai circuit fait des kilomètres : ramené à 450 m, sa route se voit encore sur une petite image
  const p = scene.p, V = THREE.Vector3, P = [], T = Math.tan(25 * Math.PI / 180), [x0, z0, x1, z1] = scene.bornes(p), pente = reel || Math.max(x1 - x0, z1 - z0) > 600 ? 1 : 0.66; let mieux = null;
  for (let i = 0; i < p.n; i += 3) for (const c of [-1, 1]) { const e = c * (p.demi[i] + 4); P.push(new V(p.x[i] - p.dz[i] * e, p.h[i], p.z[i] + p.dx[i] * e), new V(p.x[i], p.h[i] + 7, p.z[i])); } for (const q of p.cubes) P.push(new V(q.x, q.haut, q.z), new V(q.x2, q.haut, q.z2), new V(q.x, q.bas, q.z2), new V(q.x2, q.bas, q.z));
  for (let k = 0; k < 12; k++) {
    const C = { x: P[0].x, y: p.sol, z: P[0].z, dist: 1500, lacet: k * Math.PI / 6, tangage: pente }; let b;
    for (let e = 0; e < 24; e++) { scene.libre(C); b = [1, 1, -1, -1].map(s => s * 1e9); for (const q of P) { const v = q.clone().project(scene.cam); b = [Math.min(b[0], v.x), Math.min(b[1], v.y), Math.max(b[2], v.x), Math.max(b[3], v.y)]; }
      const u = (b[0] + b[2]) / 2 * C.dist * T * L / H, w = (b[1] + b[3]) / 2 * C.dist * T / Math.sin(pente), c = Math.cos(C.lacet), s = Math.sin(C.lacet); C.x += c * u - s * w; C.z += -s * u - c * w; C.dist = Math.max(45, C.dist * (1 + Math.max(b[2] - b[0], b[3] - b[1]) / 1.86) / 2); } // à petits pas : la perspective change avec la distance
    if (b.every(v => Math.abs(v) < 1) && (!mieux || C.dist < mieux.dist)) mieux = C;
  }
  scene.libre(mieux); scene.dessiner(); const t = document.createElement('canvas'), x = t.getContext('2d'); t.width = L / 2; t.height = H / 2; x.imageSmoothingQuality = 'high'; x.drawImage(scene.r.domElement, 0, 0, L / 2, H / 2); return t.toDataURL('image/webp', 0.72);
}
(async () => {
  const s = http.createServer((q, r) => { const f = path.join(__dirname, path.normalize(decodeURI(q.url.split('?')[0])).replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }); await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let file;
  const page = async () => { const p = await b.newPage({ viewport: { width: L, height: H } }); await p.route(u => u.hostname !== '127.0.0.1', r => r.abort()); await p.addInitScript(() => { window.requestAnimationFrame = () => 0; localStorage.setItem('ia-perf', 'false'); }); await p.goto(`http://127.0.0.1:${s.address().port}/`); await p.waitForTimeout(1500); return p; };
  const ouvrir = (p, o) => p.evaluate(o => { const d = document.getElementById('dCircuits'); if (!d.open) document.getElementById('bCircuits').click(); document.querySelectorAll('#ongletsC button')[o].click(); return [...document.querySelectorAll('[data-photo]')].map(i => [i.dataset.photo, i.closest('button').querySelector('span').firstChild.textContent]); }, o);
  try {
    fs.mkdirSync(path.join(__dirname, 'vignettes'), { recursive: true }); const un = await page(); file = [];
    for (const o of [0, 1]) for (const [id, nom] of await ouvrir(un, o)) { if (file.some(f => f.id === id)) throw Error('Deux circuits ont la même photo : ' + id); if (tout || args.includes(nom) || !args.length && !fs.existsSync(path.join(__dirname, id))) file.push({ o, id }); }
    console.log(file.length + ' photos à faire');
    await Promise.all([un, ...await Promise.all(Array.from({ length: Math.min(3, file.length) }, page))].map(async p => { for (let f; f = file.shift();) { await ouvrir(p, f.o); const d = await p.evaluate(photo, [f.id, L, H, f.o === 1]); fs.writeFileSync(path.join(__dirname, f.id), Buffer.from(d.split(',')[1], 'base64')); } }));
  } finally { await b.close(); s.close(); }
})();
