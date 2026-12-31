/* La vue 3D : stade, circuit, voitures. Ne décide de rien, elle dessine le Monde de sim.js. */
'use strict';
(function () {
  // Les couleurs écrites en #hex sont celles de l'écran ; la lumière se calcule en linéaire.
  const style = THREE.Color.prototype.setStyle; THREE.Color.prototype.setStyle = function (s) { style.call(this, s); return this.convertSRGBToLinear(); };
  const SOLEIL = new THREE.Vector3(-190, 165, 120).normalize(), HORIZON = '#c3d5dc';
  const MAX = 1000, V3 = THREE.Vector3;
  const coul = c => new THREE.Color(c), S = Sim;
  const hasard = x => () => (x = (x * 16807) % 2147483647) / 2147483647; // toujours le même décor pour un circuit

  const image = c => { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
  const BRUIT = `float hach(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float bruit(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hach(i),hach(i+vec2(1,0)),f.x),mix(hach(i+vec2(0,1)),hach(i+vec2(1,1)),f.x),f.y);}`;
  // Ajoute du grain à une matière d'après la position dans le monde ; code : GLSL qui modifie diffuseColor.
  function grain(mat, cle, code, uni = {}) {
    mat.customProgramCacheKey = () => cle;
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMonde=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;\n' + Object.keys(uni).map(k => `uniform vec4 ${k};`).join('') + BRUIT).replace('#include <color_fragment>', `#include <color_fragment>\n{vec2 q=vMonde.xz;float pres=1.-smoothstep(40.,220.,distance(cameraPosition,vMonde));${code}}`);
    };
    return mat;
  }

  /* ---------- Outils de géométrie ---------- */
  function fusion(liste) { // liste de géométries -> une seule, positions et normales seulement
    const g = liste.map(q => q.index ? q.toNonIndexed() : q), nb = g.reduce((s, q) => s + q.attributes.position.count, 0);
    const pos = new Float32Array(nb * 3), nor = new Float32Array(nb * 3); let k = 0;
    for (const q of g) { if (!q.attributes.normal) q.computeVertexNormals(); pos.set(q.attributes.position.array, k); nor.set(q.attributes.normal.array, k); k += q.attributes.position.count * 3; }
    const r = new THREE.BufferGeometry();
    r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    return r;
  }
  // Boîte dont l'avant (z+) peut être rétréci (av) et le dessus aussi (ht).
  function boite(l, h, L, x, y, z, av = 1, ht = 1) {
    const g = new THREE.BoxGeometry(l, h, L).toNonIndexed(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getZ(i) > 0 ? av : 1, t = p.getY(i) > 0 ? ht : 1;
      p.setXYZ(i, p.getX(i) * a * t, p.getY(i) > 0 ? (p.getY(i) + h / 2) * a - h / 2 : p.getY(i), p.getZ(i) * (p.getY(i) > 0 ? (ht + 1) / 2 : 1));
    }
    g.computeVertexNormals(); g.translate(x, y, z); return g;
  }
  const roue = (r, l, x, z) => { const g = new THREE.CylinderGeometry(r, r, l, 14); g.rotateZ(Math.PI / 2); g.translate(x, r, z); return g; };
  const casque = (x, y, z) => { const g = new THREE.SphereGeometry(0.24, 10, 8); g.translate(x, y, z); return g; };

  /* ---------- Modèles fournis : l'avant est vers z+, longueur d'environ 5 m ---------- */
  // peinture : pièces colorées selon le classement ; sombre : pneus, vitres, pilote.
  const MODELES = {
    formule: () => ({
      peinture: fusion([boite(0.95, 0.5, 2.5, 0, 0.5, -0.55, 0.85, 0.8), boite(0.8, 0.42, 2, 0, 0.48, 1.65, 0.4), boite(0.55, 0.55, 1.1, 0, 0.95, -1.05, 0.7, 0.5),
        boite(0.6, 0.4, 1.7, 0.72, 0.42, -0.5, 0.7), boite(0.6, 0.4, 1.7, -0.72, 0.42, -0.5, 0.7), boite(2, 0.08, 0.5, 0, 0.25, 2.55), boite(1.6, 0.08, 0.5, 0, 1.12, -2.25), boite(0.07, 0.6, 0.6, 0.8, 0.9, -2.25), boite(0.07, 0.6, 0.6, -0.8, 0.9, -2.25)]),
      sombre: fusion([roue(0.38, 0.42, 0.95, 1.6), roue(0.38, 0.42, -0.95, 1.6), roue(0.42, 0.52, 0.95, -1.6), roue(0.42, 0.52, -0.95, -1.6), casque(0, 0.98, -0.2), boite(1.7, 0.08, 0.1, 0, 0.42, 1.6), boite(1.7, 0.08, 0.1, 0, 0.45, -1.6)])
    }),
    gt: () => ({
      peinture: fusion([boite(1.85, 0.5, 4.5, 0, 0.6, 0, 0.88), boite(1.5, 0.12, 1.5, 0, 1.33, -0.35, 1, 0.9), boite(1.75, 0.07, 0.4, 0, 1.25, -2.1), boite(0.08, 0.4, 0.3, 0.6, 1.02, -2.1), boite(0.08, 0.4, 0.3, -0.6, 1.02, -2.1)]),
      sombre: fusion([boite(1.6, 0.5, 2.3, 0, 1.06, -0.3, 0.95, 0.78), boite(1.9, 0.14, 4.55, 0, 0.32, 0, 0.9), roue(0.36, 0.3, 0.85, 1.4), roue(0.36, 0.3, -0.85, 1.4), roue(0.36, 0.3, 0.85, -1.4), roue(0.36, 0.3, -0.85, -1.4)])
    }),
    camion: () => ({
      peinture: fusion([boite(2.1, 1.7, 2.9, 0, 1.75, -0.9), boite(2, 1.35, 1.35, 0, 1.4, 1.45, 0.95)]),
      sombre: fusion([boite(1.7, 0.25, 4.6, 0, 0.7, 0), boite(1.75, 0.55, 0.2, 0, 1.6, 2.1, 0.95), roue(0.5, 0.4, 0.85, 1.4), roue(0.5, 0.4, -0.85, 1.4), roue(0.5, 0.4, 0.85, -1.5), roue(0.5, 0.4, -0.85, -1.5)])
    })
  };

  class Scene3D {
    constructor(toile) {
      this.r = new THREE.WebGLRenderer({ canvas: toile, antialias: true });
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
      const s = this.s = new THREE.Scene();
      s.fog = new THREE.Fog(0xc3d5dc, 800, 3300); s.background = coul(HORIZON); // brume : même teinte que HORIZON, ajoutée après la conversion des couleurs
      this.r.outputEncoding = THREE.sRGBEncoding; this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 0.78;
      this.cam = new THREE.PerspectiveCamera(50, 1, 1, 6500);
      s.add(new THREE.HemisphereLight('#cfe4ff', '#7c8a5c', 0.75));
      const so = this.soleil = new THREE.DirectionalLight('#ffe3b8', 1.85);
      so.castShadow = true; so.shadow.mapSize.set(2048, 2048); so.shadow.bias = -0.0001; so.shadow.normalBias = 0.06;
      s.add(so, so.target);
      this.decor(); this.groupePiste = new THREE.Group(); this.groupeStade = new THREE.Group(); s.add(this.groupePiste, this.groupeStade);
      // Rayons de la voiture suivie
      this.lignes = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, toneMapped: false }));
      this.lignes.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 6), 3)); this.lignes.frustumCulled = false;
      this.chocs = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#f0431e', size: 7, sizeAttenuation: false, toneMapped: false }));
      this.chocs.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3)); this.chocs.frustumCulled = false;
      s.add(this.lignes, this.chocs);
      this.vue = { cible: new V3(), cap: 0, lacet: 0, tangage: 0.27, dist: 50, pret: false };
      this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new V3(); this.un = new V3(1, 1, 1); this.c = new THREE.Color();
      this.modele(MODELES.formule());
    }

    decor() { // le ciel (dégradé, soleil, nuages) et ses reflets sur les voitures
      const ciel = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 24), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { soleil: { value: SOLEIL }, horizon: { value: coul(HORIZON) } },
        vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
        fragmentShader: `varying vec3 d;uniform vec3 soleil,horizon;${BRUIT}
          float nuee(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*bruit(p);p=p*2.03+7.1;a*=.5;}return s;}
          void main(){vec3 v=normalize(d);float h=max(v.y,0.),k=max(dot(v,soleil),0.);
            vec3 c=mix(horizon,vec3(.045,.17,.46),pow(smoothstep(0.,.75,h),.62));
            c+=vec3(1.,.62,.3)*(.28*pow(k,6.)+.5*pow(k,60.))+vec3(6.,5.,3.5)*smoothstep(.9994,.9998,k);
            if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.5;float n=nuee(p),o=nuee(p+soleil.xz*.16);float m=smoothstep(.5,.74,n)*smoothstep(.015,.2,v.y);
              vec3 b=mix(vec3(.93,.93,.95),vec3(.5,.56,.66),clamp((o-.42)*2.2,0.,1.))+vec3(.5,.3,.12)*pow(k,5.);c=mix(c,b,m*.92);}
            gl_FragColor=vec4(c,1.);
            #include <encodings_fragment>
          }` }));
      ciel.frustumCulled = false; ciel.renderOrder = 1; // au fond et dessiné en dernier : les nuages ne sont calculés que là où on les voit
      this.s.add(ciel); this.ciel = ciel;
      const s = new THREE.Scene(), sol = new THREE.Mesh(new THREE.CircleGeometry(500, 24), new THREE.MeshBasicMaterial({ color: '#4d6b3c' })), petit = ciel.clone(); petit.scale.setScalar(0.03); sol.rotation.x = -Math.PI / 2; sol.position.y = -4; s.add(petit, sol);
      const g = new THREE.PMREMGenerator(this.r); this.s.environment = g.fromScene(s, 0.01, 0.1, 1000).texture; g.dispose();
    }

    /* ---------- Piste ---------- */
    // Les matières ne sont pas libérées exprès : three.js jetterait leur programme et le recompilerait à chaque retouche du circuit.
    vider(G) { G.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) if (m.map) m.map.dispose(); }); G.clear(); }
    piste(p, edite) { // edite : pendant l'édition, le stade ne bouge pas tant que le circuit y tient
      this.p = p; this.ySol = p.sol; this.vider(this.groupePiste); this.route(p, this.groupePiste);
      const b = p.bornes, sol = p.sol; this.centre = new V3((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); this.etendue = Math.max(b[2] - b[0], b[3] - b[1]);
      const s = this.bStade, change = !s || b.some((v, i) => v !== s.b[i]); this.stadeVieux = !!edite && change && !!s && b[0] > s.b[0] - 80 && b[1] > s.b[1] - 80 && b[2] < s.b[2] + 80 && b[3] < s.b[3] + 80; if (!edite || change && !this.stadeVieux) this.rangerStade(true); this.groupeStade.position.y = sol - this.bStade.y;
      this.vue.pret = false;
    }
    route(p, G, nu) { // la route et ce qui est posé dessus, dans le groupe G. nu : une pièce seule, sans l'élan ni la fuite, avec les arches de checkpoint si nu vaut 'cp'
      const i0 = nu ? p.depart : 0, i1 = nu ? p.arrivee : p.ouvert ? p.n - 1 : p.n, n = p.n, D = i => p.demi[i], B = i => p.demi[i] + 1.6, moins = f => i => -f(i), dev = i => p.dev ? p.dev[i] : 0, sol = p.sol;
      const pos = [], col = [], lisses = [], val = (q, i) => typeof q === 'function' ? q(i) : q; // lisses : [place, normale] des bandes à plat
      const normale = i => { const t = Math.tan(p.pente[i]), d = dev(i), l = Math.hypot(t, d, 1); return [(-p.dx[i] * t - p.dz[i] * d) / l, 1 / l, (p.dx[i] * d - p.dz[i] * t) / l]; };
      const pt = (i, e, y) => [p.x[i] - p.dz[i] * e, p.h[i] + y - e * dev(i), p.z[i] + p.dx[i] * e];
      // Une bande le long de la piste, entre deux écarts (e, hauteur), fixes ou fonctions de i. couleur(i) nulle : morceau sauté.
      const bande = (e1, y1, e2, y2, couleur) => {
        for (let i = i0; i < i1; i++) {
          const c = p.trou[i] || p.trou[(i + 1) % n] ? null : couleur(i); if (!c) continue;
          if (val(e1, i) > val(e2, i)) [e1, y1, e2, y2] = [e2, y2, e1, y1]; // face vers le haut, sinon les ombres se trompent de côté
          const s = (i + 1) % n, a = pt(i, val(e1, i), y1), b = pt(i, val(e2, i), y2), d = pt(s, val(e1, s), y1), f = pt(s, val(e2, s), y2);
          if (val(e1, i) !== val(e2, i)) { const N = normale(i), M = normale(s); lisses.push([pos.length, [...N, ...N, ...M, ...N, ...M, ...M]]); }
          pos.push(...a, ...b, ...d, ...b, ...f, ...d); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
        }
      };
      const gris = coul('#5a5d62'), gomme = coul('#484b50'), beton = coul('#c2c5c3'), flanc = coul('#7b858b'), blanc = coul('#ffffff'), rouge = coul('#d42a22');
      const lisse = Float64Array.from(p.courbe, (_, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += p.courbe[(i + k + n) % n]; return s / 13; });
      const vibreur = i => { for (let k = -4; k <= 4; k += 2) if (Math.abs(p.courbe[(i + k + n) % n]) > 0.009) return (i >> 1) & 1 ? rouge : blanc; return null; };
      const ligne = i => S.borne(lisse[i] * D(i) * 52, -D(i) * 0.6, D(i) * 0.6); // trace de gomme, vers l'intérieur des virages
      const jaune = coul('#f5bb12'), terrains = [null, null, coul('#9c6a3c'), coul('#c4e9f7'), coul('#4a3a26')], tremplin = i => { for (let k = 1; k <= 7; k++) if (p.trou[(i + k) % n]) return k & 1 ? jaune : gris; return p.sols && terrains[p.sols[i]] || gris; };
      bande(moins(D), 0, D, 0, tremplin); bande(i => ligne(i) - 1.5, 0.012, i => ligne(i) + 1.5, 0.012, i => p.sols && p.sols[i] ? null : gomme);
      const orange = coul('#ff7a00'), or = coul('#ffe14a'); // turbos : des bandes en travers de la plaque
      if (p.turbos) for (let t = 0; t < Math.max(...p.turbos.map(q => q ? q.length : 0)); t++) { const q = i => p.turbos[i] && p.turbos[i][t], v = (i, c) => { const o = q(i) || q((i + n - 1) % n); return o ? S.borne(o[0] + c * o[1], -D(i), D(i)) : 0; }; bande(i => v(i, -1), 0.04, i => v(i, 1), 0.04, i => q(i) ? (i & 1 ? orange : or) : null); }
      for (const s of [-1, 1]) {
        const b = d => i => s * (D(i) + d);
        bande(b(-0.4), 0.025, b(-0.1), 0.025, () => blanc);
        bande(b(-0.05), 0.05, b(1.2), 0.07, vibreur);
        bande(b(0), -0.02, b(1.6), -0.02, () => beton);
        bande(b(1.6), -0.02, b(1.6), -1.6, () => flanc);
      }
      bande(moins(B), -1.6, B, -1.6, i => p.h[i] - 1.6 > sol ? flanc : null);
      for (let k = 1; k <= 12 && !nu; k++) { // cases de départ
        const i = p.ouvert ? p.depart - k * 4 : (n * 4 - k * 4) % n; if (i < 0) break; const e = D(i) * (k & 1 ? -0.45 : 0.45), c = (u, w) => { const q = pt(i, e + u, 0.03); return [q[0] + p.dx[i] * w, q[1], q[2] + p.dz[i] * w]; };
        for (const [u1, w1, u2, w2] of [[-1.4, 0, 1.4, 0.25], [-1.4, -1.6, -1.2, 0], [1.2, -1.6, 1.4, 0]]) { pos.push(...c(u1, w1), ...c(u2, w1), ...c(u1, w2), ...c(u2, w1), ...c(u2, w2), ...c(u1, w2)); for (let j = 0; j < 6; j++) col.push(1, 1, 1); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); for (const [k, n] of lisses) g.attributes.normal.array.set(n, k);
      const route = new THREE.Mesh(g, grain(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, envMapIntensity: 0.35 }), 'route', 'diffuseColor.rgb*=.86+.16*bruit(q*.35)+.12*bruit(q*1.7)+pres*.16*(bruit(q*14.)-.5);')); route.receiveShadow = route.castShadow = true; G.add(route);
      // Piliers sous la route en hauteur, sauf là où ils tomberaient sur une autre portion
      const pil = [];
      for (let i = i0; i < Math.min(n, i1 + 1); i += 8) for (const s of [-1, 1]) {
        const [x, y, z] = pt(i, s * D(i) * 0.72, 0), H = y - 1.5 - sol; if (H < 0.6 || p.trou[i]) continue;
        let libre = true; for (let j = 0; j < n && libre; j++) if (p.h[j] < p.h[i] - 3 && Math.hypot(p.x[j] - x, p.z[j] - z) < D(j) + 3) libre = false;
        if (libre) pil.push([x, sol + H / 2, z, 0, 1, H, 1]);
      }
      this.semer(new THREE.CylinderGeometry(0.55, 0.7, 1, 10), '#c9d0d3', pil, null, G);
      if (p.blocs.length) { const g = new THREE.CylinderGeometry(1, 1, 1, 20), l = (y, h, r) => p.blocs.map(b => [b.x, b.y + y, b.z, 0, b.r * r, h, b.r * r]); this.semer(g, '#d42a22', l(1, 2, 1), null, G); this.semer(g.clone(), '#ffffff', l(1.1, 0.6, 1.02), null, G); }
      if (!nu) { if (p.ouvert) this.arche(p, G, p.depart, 'DÉPART', '#0f7a35', false); this.arche(p, G, p.arrivee, 'ARRIVÉE', '#d42a22', true); } if (!nu || nu === 'cp') p.controles.slice(1).forEach((i, k) => this.arche(p, G, i, 'CHECKPOINT ' + (k + 1), '#1769c2', false));
    }
    rangerStade(force) { if (!force && !this.stadeVieux) return; this.stadeVieux = false; this.vider(this.groupeStade); this.bStade = { b: this.p.bornes, y: this.ySol }; this.groupeStade.position.y = 0; const b = this.p.bornes; this.centre.set((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); this.stade(b); }
    // Beaucoup de copies d'une même forme. liste : [x, y, z, angle, sx, sy, sz, couleur]
    semer(geo, couleur, liste, mat, G = this.groupePiste) {
      const M = new THREE.InstancedMesh(geo, mat || new THREE.MeshLambertMaterial({ color: couleur }), Math.max(1, liste.length)), q = new THREE.Quaternion(), haut = new V3(0, 1, 0);
      liste.forEach((o, k) => { M.setMatrixAt(k, this.m.compose(new V3(o[0], o[1], o[2]), q.setFromAxisAngle(haut, o[3]), new V3(o[4], o[5], o[6]))); if (o[7]) M.setColorAt(k, coul(o[7])); });
      M.count = liste.length; M.castShadow = !mat; M.frustumCulled = false; G.add(M);
    }

    /* ---------- Le stade : un grand terrain plat, des tribunes géantes tout autour ---------- */
    stade(b) {
      const G = this.groupeStade, y0 = this.ySol, cx = this.centre.x, cz = this.centre.z, h = hasard(11);
      const A = Math.max(260, (b[2] - b[0]) / 2 + 150), B = Math.max(230, (b[3] - b[1]) / 2 + 150), R = Math.min(A, B) * 0.7; // au moins 150 m d'herbe autour du circuit
      this.demiStade = B + 25;
      const motif = (l, H, dessin) => { const c = document.createElement('canvas'); c.width = l; c.height = H; dessin(c.getContext('2d')); const t = image(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
      // Tour du terrain : rectangle aux coins arrondis, avec la direction vers l'extérieur
      const tour = [];
      for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= 24; k++) { const a = (a0 + k / 24) * Math.PI / 2; tour.push([cx + sx * (A - R) + Math.cos(a) * R, cz + sz * (B - R) + Math.sin(a) * R, Math.cos(a), Math.sin(a)]); }
      const N = tour.length, arc = [0]; for (let i = 0; i < N; i++) { const q = tour[(i + 1) % N]; arc.push(arc[i] + Math.hypot(q[0] - tour[i][0], q[1] - tour[i][1])); }
      const T = arc[N];
      const disque = (d, y, mat) => { const s = new THREE.Shape(tour.map(p => new THREE.Vector2(p[0] + p[2] * d, -(p[1] + p[3] * d)))), m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat); m.rotation.x = -Math.PI / 2; m.position.y = y0 + y; m.receiveShadow = true; G.add(m); };
      // Pelouse : damier de tonte de 16 m, brins de près, et l'ombre que le toit jette sur le terrain
      const o = 82 / SOLEIL.y;
      disque(0.5, 0, grain(new THREE.MeshLambertMaterial({ color: '#5f8f3c' }), 'pelouse', `
        vec2 c=q/16.;vec2 w=fwidth(c)+.02;vec2 t=smoothstep(vec2(0.),w,abs(fract(c)-.5)*2.)*.0+step(.5,fract(c*.5));float damier=abs(t.x-t.y);
        diffuseColor.rgb*=mix(.84,1.08,damier)*(.8+.28*bruit(q*.021)+.16*bruit(q*.11)+pres*.5*(bruit(q*vec2(5.,2.2))*.6+bruit(q*13.)*.4-.5));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.22,1.06,.72),smoothstep(.45,.9,bruit(q*.013+4.))*.5);
        vec2 e=abs(q-toit.xy-ombre.xy)-(toit.zw-ombre.z);float sd=length(max(e,0.))+min(max(e.x,e.y),0.)-ombre.z;diffuseColor.rgb*=mix(vec3(1.),vec3(.3,.37,.5),smoothstep(-2.,2.,sd));`,
        { toit: { value: new THREE.Vector4(cx, cz, A + 40, B + 40) }, ombre: { value: new THREE.Vector4(-SOLEIL.x * o, -SOLEIL.z * o, R + 40, 0) } }));
      // Anneau entre deux points du profil [recul, hauteur, lumière] ; un motif de lu mètres sur lv mètres
      const anneau = (a, z, mat, lu = 9, lv = 9) => {
        const pos = [], uv = [], col = [], nu = Math.round(T / lu), H = Math.hypot(z[0] - a[0], z[1] - a[1]) / lv, la = a[2] === undefined ? 1 : a[2], lz = z[2] === undefined ? 1 : z[2];
        for (let i = 0; i < N; i++) {
          const p = tour[i], q = tour[(i + 1) % N], u = arc[i] / T * nu, v = arc[i + 1] / T * nu, f = (o, c) => [o[0] + o[2] * c[0], y0 + c[1], o[1] + o[3] * c[0]];
          pos.push(...f(p, a), ...f(q, a), ...f(p, z), ...f(q, a), ...f(q, z), ...f(p, z)); uv.push(u, 0, v, 0, u, H, v, 0, v, H, u, H); for (const l of [la, la, lz, la, lz, lz]) col.push(l, l, l);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); G.add(m); return m;
      };
      const plein = (c, e = '#000000') => new THREE.MeshLambertMaterial({ color: c, emissive: e, side: THREE.DoubleSide, vertexColors: true });
      const HABITS = ['#d42a22', '#ffc81e', '#1f6fd0', '#ffffff', '#f08a24', '#22303a', '#4fa03c', '#e2b199'];
      const gradins = (sieges, graine) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: true, map: motif(1024, 512, x => { // 32 m sur 16 m : 16 rangs, un escalier
        const h = hasard(graine);
        for (let r = 0; r < 16; r++) {
          const Y = r * 32, g = x.createLinearGradient(0, Y, 0, Y + 32); g.addColorStop(0, '#737d84'); g.addColorStop(0.75, '#5a646b'); g.addColorStop(1, '#2b3237'); x.fillStyle = g; x.fillRect(0, Y, 1024, 32);
          for (let k = 0; k < 60; k++) { const X = 48 + k * 16; x.fillStyle = sieges; x.fillRect(X + 2, Y + 15, 12, 12); if (h() < 0.9) { x.fillStyle = h() < 0.62 ? sieges : HABITS[h() * 8 | 0]; x.fillRect(X + 2, Y + 11, 12, 16); x.fillStyle = '#0000002e'; x.fillRect(X + 11, Y + 11, 3, 16); x.fillStyle = ['#e2b199', '#8a5a3c', '#f0cdb4', '#3a2a22'][h() * 4 | 0]; x.fillRect(X + 5, Y + 3, 7, 8); } }
        }
        x.fillStyle = '#b9c0c3'; x.fillRect(4, 0, 34, 512); x.fillStyle = '#7d868b'; for (let r = 0; r < 32; r++) x.fillRect(4, r * 16, 34, 4);
      }) });
      const ruban = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, map: motif(2048, 64, x => { // panneaux lumineux, marques inventées
        [['IA CIRCUIT', '#c9261d', '#fff'], ['NEURONE', '#101a21', '#fff'], ['TURBO 300', '#f5bb12', '#17222a'], ['VIRAGE', '#155da8', '#fff']].forEach(([m, f, e], k) => { x.fillStyle = f; x.fillRect(k * 512, 0, 512, 64); x.fillStyle = e; x.font = '700 52px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m, k * 512 + 256, 35); });
      }) });
      // Façade : poteaux clairs, vitrages, étages ; 24 m sur 48 m
      const facade = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.5, map: motif(512, 1024, x => {
        x.fillStyle = '#e4e2dc'; x.fillRect(0, 0, 512, 1024);
        for (let e = 0; e < 4; e++) for (let k = 0; k < 4; k++) { const X = 14 + k * 128, Y = 70 + e * 240, g = x.createLinearGradient(0, Y, 0, Y + 175); g.addColorStop(0, '#5f8aa6'); g.addColorStop(0.5, '#2c4a60'); g.addColorStop(1, '#1b2f3f'); x.fillStyle = g; x.fillRect(X, Y, 100, 175); x.fillStyle = '#c9cdcc'; x.fillRect(X + 48, Y, 4, 175); x.fillRect(X, Y + 84, 100, 4); if (h() < 0.3) { x.fillStyle = '#ffd98a90'; x.fillRect(X, Y + 88, 48, 87); } }
        for (let e = 0; e < 4; e++) { x.fillStyle = '#b5b3ac'; x.fillRect(0, 252 + e * 240, 512, 10); }
      }) });
      // Bord du terrain, deux étages de tribunes, toit ; le troisième nombre assombrit ce qui est sous le toit
      anneau([-9, 0.05], [0, 0.05], plein('#6d7274')); anneau([-9.5, 0.07], [-9, 0.07], plein('#ffffff'));
      anneau([0, 0], [0, 3], ruban, 96, 3); anneau([0, 3], [5, 3], plein('#b9c0c3'));
      anneau([5, 3, 1], [50, 27, 0.62], gradins('#1f62b8', 5), 32, 16);
      anneau([50, 27, 0.5], [50, 33, 0.3], plein('#39444b')); anneau([43, 33, 0.5], [50, 33, 0.3], plein('#39444b')); anneau([43, 33], [43, 37], ruban, 128, 4);
      anneau([43, 37, 1], [98, 74, 0.42], gradins('#c8281f', 9), 32, 16);
      anneau([98, 74, 0.45], [98, 88, 0.25], plein('#8f999e'));
      anneau([98, 88, 0.45], [40, 82, 0.95], plein('#e8ebea', '#1c2024'));
      anneau([39.5, 81.5], [39.5, 85.5], plein('#c9261d')); 
      const toit = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.6, map: motif(256, 256, x => { x.fillStyle = '#eceeed'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#c4cacc'; for (let k = 0; k < 4; k++) { x.fillRect(k * 64, 0, 4, 256); x.fillRect(0, k * 64, 256, 2); } x.fillStyle = '#8fb3c8'; x.fillRect(68, 0, 60, 256); }) });
      anneau([39.5, 85.5], [104, 95], toit, 24, 24); anneau([104, 95], [106, 84], plein('#c9261d')); anneau([106, 84], [101, 80, 0.5], plein('#aeb3b4'));
      anneau([101, 0, 0.75], [101, 80, 0.85], facade, 24, 48);
      // Projecteurs, charpente du toit, grands poteaux de façade
      const cote = (pas, faire) => { const nb = Math.round(T / pas); let i = 0; for (let k = 0; k < nb; k++) { const d = k * T / nb; while (arc[i + 1] < d) i++; const f = (d - arc[i]) / Math.max(1e-6, arc[i + 1] - arc[i]), p = tour[i], q = tour[(i + 1) % N], v = [0, 1, 2, 3].map(j => p[j] + (q[j] - p[j]) * f); faire((r, y) => [v[0] + v[2] * r, y0 + y, v[1] + v[3] * r], Math.atan2(v[2], v[3]), k); } };
      const lampes = [], nerv = [], pot = [], cube = () => new THREE.BoxGeometry(1, 1, 1), clair = new THREE.MeshLambertMaterial({ color: '#dfe2e1' });
      cote(24, (p, a) => { lampes.push([...p(38.6, 80.2), a, 10, 2, 1.2]); pot.push([...p(103.5, 40), a, 2, 82, 5]); }); cote(48, (p, a) => nerv.push([...p(70, 92.6), a, 1.4, 3, 66]));
      this.semer(cube(), null, lampes, new THREE.MeshBasicMaterial({ color: '#fff6da', toneMapped: false }), G); this.semer(cube(), null, nerv, clair, G); this.semer(cube(), null, pot, clair, G);
      // Écrans géants : génération et record
      const c = this.cEcran = document.createElement('canvas'); c.width = 1024; c.height = 448; this.tEcran = image(c);
      const cadre = new THREE.MeshLambertMaterial({ color: '#222b31' }), dalle = new THREE.MeshBasicMaterial({ map: this.tEcran, fog: false, toneMapped: false });
      for (const [x, z, a] of [[cx, cz - B - 36, 0], [cx, cz + B + 36, Math.PI], [cx - A - 36, cz, Math.PI / 2], [cx + A + 36, cz, -Math.PI / 2]]) { const g = new THREE.Group(), f = new THREE.Mesh(new THREE.BoxGeometry(92, 40, 3), cadre), d = new THREE.Mesh(new THREE.PlaneGeometry(89, 38), dalle); d.position.z = 1.6; g.add(f, d); g.position.set(x, y0 + 59, z); g.rotation.y = a; G.add(g); }
      this.tableau(...(this.lignesEcran || ['IA CIRCUIT', '']));
      // Dehors : de l'herbe jusqu'à l'horizon, rien d'autre
      const pre = new THREE.Mesh(new THREE.CircleGeometry(4500, 64), grain(new THREE.MeshLambertMaterial({ color: '#7d9455' }), 'pre', 'diffuseColor.rgb*=.62+.42*bruit(q*.006)+.3*bruit(q*.03)+.14*bruit(q*.2);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.35,1.12,.7),smoothstep(.5,.8,bruit(q*.004+9.)));'));
      pre.rotation.x = -Math.PI / 2; pre.position.set(cx, y0 - 0.6, cz); G.add(pre);
    }
    tableau(haut, bas) {
      this.lignesEcran = [haut, bas]; const x = this.cEcran.getContext('2d'); x.fillStyle = '#0d1a22'; x.fillRect(0, 0, 1024, 448); x.fillStyle = '#d42a22'; x.fillRect(0, 0, 1024, 26); x.fillRect(0, 422, 1024, 26);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = '700 150px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillText(haut, 512, bas ? 160 : 232, 980); x.fillStyle = '#ffc81e'; x.font = '700 110px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillText(bas, 512, 315, 980); this.tEcran.needsUpdate = true;
    }
    // Zones de points, posées à plat sur la route : vertes si elles récompensent, rouges si elles punissent.
    zones(liste) {
      if (this.mZones) { this.s.remove(this.mZones); this.mZones.geometry.dispose(); this.mZones.material.dispose(); this.mZones = null; }
      const p = this.p, pos = [], col = [], vert = coul('#17c553'), rouge = coul('#f0301a');
      const pres = (x, z, de, a) => { let m = de, d = Infinity; for (let i = de; i <= a; i++) { const j = (i + p.n * 9) % p.n, c = (p.x[j] - x) ** 2 + (p.z[j] - z) ** 2; if (c < d) { d = c; m = j; } } return m; };
      liste.forEach((q, k) => {
        const m = pres(q.x, q.z, 0, p.n - 1), f = Math.ceil(q.r / p.pas) + 3, demi = p.demi[m]; if (Math.abs(S.ecart(p, m, q.x, q.z)) > demi + q.r) return;
        const pt = (x, z) => { const i = pres(x, z, m - f, m + f), e = S.borne(S.ecart(p, i, x, z), -demi, demi), l = (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i]; return [p.x[i] + p.dx[i] * l - p.dz[i] * e, p.h[i] + l * Math.tan(p.pente[i]) - (p.dev ? e * p.dev[i] : 0) + 0.05 + k % 40 * 0.0005, p.z[i] + p.dz[i] * l + p.dx[i] * e]; };
        const o = pt(q.x, q.z), t = Array.from({ length: 21 }, (_, j) => pt(q.x + Math.cos(j * Math.PI / 10) * q.r, q.z + Math.sin(j * Math.PI / 10) * q.r)), c = q.p > 0 ? vert : rouge;
        for (let j = 0; j < 20; j++) { pos.push(...o, ...t[j + 1], ...t[j]); for (let u = 0; u < 3; u++) col.push(c.r, c.g, c.b); }
      });
      if (!pos.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      this.mZones = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); this.s.add(this.mZones);
    }
    arche(p, G, i, mot, fond, damier) { // damier : la ligne d'arrivée
      const t = document.createElement('canvas'); t.width = 1024; t.height = 128; const c = t.getContext('2d');
      c.fillStyle = fond; c.fillRect(0, 0, 1024, 128); if (damier) for (const x of [0, 800]) for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) & 1 ? '#10222e' : '#fff'; c.fillRect(x + a * 32, b * 32, 32, 32); }
      c.fillStyle = '#fff'; c.font = '700 86px "Saira Semi Condensed", "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mot, 512, 68);
      const tex = image(t);
      const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: damier ? '#10222e' : fond }), l = p.demi[i] * 2, L = l + 2.4;
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.4, 1.2), mat); m.position.set(s * (L / 2), 4.2, 0); m.castShadow = true; g.add(m); }
      const face = new THREE.MeshBasicMaterial({ map: tex }), ban = new THREE.Mesh(new THREE.BoxGeometry(L + 0.8, 2.2, 1.2), [mat, mat, mat, mat, face, face]); ban.position.y = 7.4; ban.castShadow = true; g.add(ban);
      if (damier) { const d = document.createElement('canvas'); d.width = 256; d.height = 32; const k = d.getContext('2d'); for (let a = 0; a < 16; a++) for (let b = 0; b < 2; b++) { k.fillStyle = (a + b) & 1 ? '#10222e' : '#fff'; k.fillRect(a * 16, b * 16, 16, 16); }
        const dm = new THREE.Mesh(new THREE.PlaneGeometry(l, l / 8), new THREE.MeshLambertMaterial({ map: image(d) })); dm.rotation.x = -Math.PI / 2; dm.position.y = 0.06; dm.receiveShadow = true; g.add(dm); }
      g.position.set(p.x[i], p.h[i], p.z[i]); g.rotation.order = 'YXZ'; g.rotation.y = Math.atan2(p.dx[i], p.dz[i]); if (p.dev) g.rotation.z = Math.atan(p.dev[i]); G.add(g);
    }

    /* ---------- Voitures ---------- */
    modele(geo) {
      for (const k of ['peinture', 'sombre']) if (this[k]) { this.s.remove(this[k]); this[k].geometry.dispose(); this[k].material.dispose(); this[k].dispose(); this[k] = null; }
      for (const k of ['peinture', 'sombre']) {
        if (!geo[k]) continue;
        const m = this[k] = new THREE.InstancedMesh(geo[k], new THREE.MeshStandardMaterial({ color: k === 'sombre' ? '#15191d' : '#ffffff', roughness: k === 'sombre' ? 0.6 : 0.34, metalness: 0, envMapIntensity: k === 'sombre' ? 0.6 : 0.4 }), MAX);
        m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; this.s.add(m);
        if (k === 'peinture') m.setColorAt(0, coul('#fff')); // avant count = 0 : la place des couleurs est réservée ici
        m.count = 0;
      }
      if (this.peinture && this.sombre) this.sombre.instanceMatrix = this.peinture.instanceMatrix; // mêmes positions : calculées et envoyées une seule fois
    }
    // Position affichée d'une voiture ; une voiture sortie part en tête-à-queue et, si la route est haute, tombe sur l'herbe.
    place(v, f, monde, sortie) {
      const p = this.p, i = v.idx; let x = v.px + (v.x - v.px) * f, z = v.pz + (v.z - v.pz) * f, tour = 0;
      let y = p.h[i] + ((x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i]) * Math.tan(p.pente[i]); if (p.dev) y -= S.ecart(p, i, x, z) * p.dev[i];
      if (p.sauts) { y = v.py + (v.y - v.py) * f; if (v.mort) y = Math.max(this.ySol, v.y - 12 * (monde.t - v.mort) ** 2); }
      if (v.mort && v.sorti) {
        const t = monde.t - v.mort, k = 1 - Math.exp(-t * 1.8), l = v.v / 1.8 * k, u = 3 * 1.8 / Math.max(v.v, 0.1); // quitte la bordure après 3 m environ
        x = v.x + Math.sin(v.a) * l; z = v.z + Math.cos(v.a) * l; tour = k * v.v * 0.05 * (v.id % 2 ? 1 : -1) * (0.4 + v.id % 7 / 6);
        if (u < 1 && !p.sauts) y = Math.max(this.ySol, y - 12 * Math.max(0, t + Math.log(1 - u) / 1.8) ** 2);
      }
      sortie.x = x; sortie.y = y; sortie.z = z; sortie.tour = tour; return sortie;
    }
    // couleurs : fonction (voiture, rang) -> THREE.Color ; ordre : voitures de la première à la dernière
    voitures(monde, ordre, f, couleur) {
      const P = {}, n = Math.min(MAX, ordre.length); let k = 0;
      for (let r = n - 1; r >= 0; r--) {
        const v = ordre[r]; this.place(v, f, monde, P);
        const p = this.p, i = v.idx, a = v.pa + (v.a - v.pa) * f + P.tour, enlair = p.sauts && (v.vol || v.mort), b = p.dev && !enlair && !v.herbe ? Math.atan(p.dev[i]) : 0, t = b ? a - Math.atan2(p.dx[i], p.dz[i]) : 0; // b : dévers, t : angle de la voiture par rapport à la route
        this.e.set(enlair ? (v.mort ? 0 : -0.7 * Math.atan2(v.vy, Math.max(v.v, 8))) : v.herbe ? 0 : -p.pente[i] * Math.cos(P.tour) - b * Math.sin(t), a, (v.mort ? 0 : v.volant * Math.min(v.v, 40) * 0.0022) + b * Math.cos(t));
        this.m.compose(this.v.set(P.x, P.y + 0.03 + (n - r) * 0.00015, P.z), this.q.setFromEuler(this.e), this.un);
        (this.peinture || this.sombre).setMatrixAt(k, this.m);
        if (this.peinture) this.peinture.setColorAt(k, couleur(v, r));
        k++;
      }
      for (const g of [this.peinture, this.sombre]) if (g) { g.count = k; g.instanceMatrix.needsUpdate = true; if (g.instanceColor) g.instanceColor.needsUpdate = true; }
    }
    sansVoitures() { for (const g of [this.peinture, this.sombre]) if (g) g.count = 0; this.lignes.visible = this.chocs.visible = false; }
    rayons(v, f, monde, visible) {
      this.lignes.visible = this.chocs.visible = visible; if (!visible) return;
      const P = this.place(v, f, monde, {}), a = v.pa + (v.a - v.pa) * f, L = this.lignes.geometry.attributes.position, C = this.chocs.geometry.attributes.position, an = v.cerveau.angles;
      an.forEach((b, i) => {
        const d = Sim.rayon(this.p, P.x, P.z, a - b), x = P.x + Math.sin(a - b) * d, z = P.z + Math.cos(a - b) * d;
        let y = P.y + 0.6 + Math.tan(this.p.pente[v.idx]) * d * Math.cos(b) - (this.p.dev ? this.p.dev[v.idx] * d * Math.sin(b) : 0); // suit la pente et le dévers
        L.setXYZ(i * 2, P.x, P.y + 0.6, P.z); L.setXYZ(i * 2 + 1, x, y, z); C.setXYZ(i, x, y, z);
      });
      this.lignes.geometry.setDrawRange(0, an.length * 2); this.chocs.geometry.setDrawRange(0, an.length); L.needsUpdate = C.needsUpdate = true;
    }

    /* ---------- Caméra ---------- */
    camera(mode, cible, cap, dt) { // cible : {x,y,z}
      const V = this.vue, k = V.pret ? 1 - Math.exp(-dt * (mode === 'tete' ? 6 : 2.5)) : 1;
      const fixe = mode === 'circuit' || mode === 'stade'; if (fixe) { cible = this.centre; cap = 0; }
      V.cible.lerp(this.v.set(cible.x, cible.y, cible.z), k);
      let d = cap - V.cap; d = Math.atan2(Math.sin(d), Math.cos(d)); V.cap += d * (V.pret ? 1 - Math.exp(-dt * (mode === 'tete' ? 3 : 0.7)) : 1);
      V.pret = true;
      const a = (fixe ? 0 : V.cap + Math.PI) + V.lacet, base = mode === 'stade' ? this.demiStade / 24 : fixe ? this.etendue * (1.16 / Math.min(1.25, this.cam.aspect)) / 24 : 1, D = V.dist * base;
      this.cam.position.set(V.cible.x + Math.sin(a) * Math.cos(V.tangage) * D, V.cible.y + 1.5 + Math.sin(V.tangage) * D, V.cible.z + Math.cos(a) * Math.cos(V.tangage) * D);
      this.cam.position.y = Math.max(this.cam.position.y, this.ySol + 1.5); // jamais sous l'herbe
      this.ciel.position.copy(this.cam.position);
      this.cam.lookAt(V.cible.x, V.cible.y + 1.5, V.cible.z);
      this.ombre(V.cible, Math.min(fixe ? this.etendue * 0.6 : Math.max(60, D * 1.6), 320));
    }
    // Caméra de l'éditeur : tourne autour du point { x, y, z } du terrain
    libre(C) {
      const k = Math.cos(C.tangage) * C.dist, c = this.v.set(C.x, C.y, C.z); this.cam.position.set(C.x + Math.sin(C.lacet) * k, Math.max(this.ySol + 3, C.y + Math.sin(C.tangage) * C.dist), C.z + Math.cos(C.lacet) * k);
      this.ciel.position.copy(this.cam.position); this.cam.lookAt(c); this.cam.updateMatrixWorld(); this.ombre(c, Math.min(Math.max(60, C.dist * 0.9), 320));
    }
    visee(a, b, l, h) { (this.oeil ||= new THREE.Raycaster()).setFromCamera({ x: a / l * 2 - 1, y: 1 - b / h * 2 }, this.cam); return this.oeil.ray; }
    ombre(cible, r) { // l'ombre du soleil autour de ce qu'on regarde
      const so = this.soleil; so.target.position.copy(cible); so.position.copy(cible).addScaledVector(SOLEIL, 330);
      if (Math.abs((this.rOmbre || 0) - r) > 8) { this.rOmbre = r; so.shadow.normalBias = r * 0.0012; Object.assign(so.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 700 }); so.shadow.camera.updateProjectionMatrix(); }
    }
    taille(l, h) { this.r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); this.r.setSize(l, h, false); this.cam.aspect = l / h; this.cam.updateProjectionMatrix(); }
    dessiner() { this.r.render(this.s, this.cam); }
    /* ---------- Maquettes de l'éditeur : une pièce seule, photographiée pour sa tuile ---------- */
    maquette(p, nu, fleche) {
      const G = new THREE.Group(); G.userData.sol = p.sol; this.route(p, G, nu); if (!fleche) return G;
      const i = p.arrivee, m = new THREE.Mesh(new THREE.ConeGeometry(7, 13, 4), new THREE.MeshBasicMaterial({ color: '#ffb400', toneMapped: false })); m.geometry.rotateY(Math.PI / 4); m.geometry.scale(1, 1, 0.3); m.geometry.rotateX(Math.PI / 2);
      m.position.set(p.x[i] + p.dx[i] * 7, p.h[i] + 1.5, p.z[i] + p.dz[i] * 7); m.rotation.y = Math.atan2(p.dx[i], p.dz[i]); G.add(m); return G;
    }
    // Dessine la maquette G dans une petite toile 2D, en passant par un coin de la vue : à appeler juste avant dessiner(), qui le recouvre.
    photographier(G, toile, lacet, tangage) {
      if (!this.vitrine) { const s = this.vitrine = new THREE.Scene(), so = new THREE.DirectionalLight('#ffe3b8', 1.85), pre = new THREE.Mesh(new THREE.CircleGeometry(3000, 40), new THREE.MeshBasicMaterial({ color: '#7fb052', toneMapped: false })); so.position.copy(SOLEIL); pre.rotation.x = -Math.PI / 2; this.preV = pre; s.background = coul('#bfe0f2'); s.environment = this.s.environment; s.add(new THREE.HemisphereLight('#cfe4ff', '#7c8a5c', 0.95), so, pre); this.camV = new THREE.PerspectiveCamera(30, 1, 1, 6000); }
      const l = toile.width, h = toile.height, r = this.r, d = r.domElement, e = r.getPixelRatio(), c = this.camV; if (l > d.width || h > d.height) return false;
      const F = new V3(Math.sin(lacet) * Math.cos(tangage), -Math.sin(tangage), Math.cos(lacet) * Math.cos(tangage)), R = new V3(-Math.cos(lacet), 0, Math.sin(lacet)), U = new V3().crossVectors(R, F); // devant, droite et haut de l'appareil photo
      if (!G.userData.cadre) { const b = new THREE.Box3().setFromObject(G), m = b.getCenter(new V3()), T = Math.tan(Math.PI / 12), v = new V3(); let D = 0; for (let k = 0; k < 8; k++) { v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : Math.max(0, b.min.y), k & 4 ? b.max.z : b.min.z).sub(m); D = Math.max(D, Math.abs(v.dot(R)) / (T * l / h) - v.dot(F), Math.abs(v.dot(U)) / T - v.dot(F)); } G.userData.cadre = { m, D: D * 1.03 }; }
      const { m, D } = G.userData.cadre; c.aspect = l / h; c.updateProjectionMatrix(); c.position.copy(m).addScaledVector(F, -D); c.lookAt(m); this.preV.position.y = G.userData.sol - 0.1; this.vitrine.add(G);
      r.setViewport(0, 0, l / e, h / e); r.setScissor(0, 0, l / e, h / e); r.setScissorTest(true); r.render(this.vitrine, c); toile.getContext('2d').drawImage(d, 0, d.height - h, l, h, 0, 0, l, h);
      r.setScissorTest(false); r.setViewport(0, 0, d.width / e, d.height / e); this.vitrine.remove(G); return true;
    }
    ecran(x, y, z, l, h) { const v = this.v.set(x, y, z).project(this.cam); return v.z > 1 ? null : [(v.x + 1) / 2 * l, (1 - v.y) / 2 * h]; }
  }

  /* ---------- Modèle .glb importé (Blender : Fichier > Exporter > glTF) ---------- */
  function lireGLB(tampon) {
    return new Promise((ok, ko) => {
      const lire = () => {
        const l = new THREE.GLTFLoader();
        l.register(() => ({ name: 'SANS_TEXTURE', loadTexture: () => Promise.resolve(new THREE.Texture()) })); // la peinture vient du classement
        l.parse(tampon, '', g => {
          try {
            const pe = [], so = []; g.scene.updateMatrixWorld(true);
            g.scene.traverse(o => {
              if (!o.isMesh) return;
              const q = new THREE.BufferGeometry(), src = o.geometry; q.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: src.attributes.position.count * 3 }, (_, i) => src.attributes.position[['getX', 'getY', 'getZ'][i % 3]](i / 3 | 0)), 3));
              if (src.index) q.setIndex(Array.from(src.index.array)); const u = q.index ? q.toNonIndexed() : q; u.applyMatrix4(o.matrixWorld); u.computeVertexNormals();
              const m = Array.isArray(o.material) ? o.material[0] : o.material, c = m && m.color; (c && Math.max(c.r, c.g, c.b) < 0.12 ? so : pe).push(u);
            });
            if (!pe.length && !so.length) throw new Error('aucune forme 3D dans ce fichier');
            if (!pe.length) pe.push(...so.splice(0));
            ok({ pe, so });
          } catch (e) { ko(e); }
        }, ko);
      };
      if (THREE.GLTFLoader) return lire();
      const s = document.createElement('script'); s.src = 'GLTFLoader.js'; s.onload = lire; s.onerror = () => ko(new Error('le lecteur 3D ne s\'est pas chargé')); document.head.append(s);
    });
  }
  // Met le modèle à 5 m de long, posé au sol, l'avant vers z+ (tours : quarts de tour choisis par la personne).
  function ajuster({ pe, so }, tours) {
    const r = { peinture: fusion(pe), sombre: so.length ? fusion(so) : null }, tous = [r.peinture, r.sombre].filter(Boolean);
    tous.forEach(g => g.rotateY(tours * Math.PI / 2));
    const b = new THREE.Box3(); tous.forEach(g => { g.computeBoundingBox(); b.union(g.boundingBox); });
    const t = b.getSize(new V3()), c = b.getCenter(new V3()), k = 5 / Math.max(t.x, t.z, 1e-6);
    tous.forEach(g => { g.translate(-c.x, -b.min.y, -c.z); g.scale(k, k, k); });
    r.triangles = tous.reduce((s, g) => s + g.attributes.position.count / 3, 0); return r;
  }
  window.Vue3D = { Scene3D, MODELES, lireGLB, ajuster };
})();
