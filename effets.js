/* Ce que les pneus laissent derrière eux : fumée et traces en dérapage, poussière sur les sols meubles, et leur couleur qui change avec le sol.
   Que de l'affichage : rien ici ne change la course. */
'use strict';
(function (G) {
  const S = G.Sim || require('./sim.js'), HERBE = 5;
  // Par sol, dans l'ordre de SOLS (sim.js). PNEUS : [couleur, part de cette couleur sur le pneu] ; sur la route (0), le pneu reste noir. POUSSIERE : couleur du nuage soulevé en roulant (sur la glace : en glissant).
  const PNEUS = [null, null, ['#a06a3c', 0.34], ['#6fc0f5', 0.2], ['#4f3820', 0.7], ['#5d8a3c', 0.2], ['#dcc08a', 0.24], ['#f0f6fa', 0.28], ['#2f9fd0', 0.12], ['#c79a5e', 0.16], ['#8f7bff', 0.2]];
  const POUSSIERE = [null, null, '#d3ae86', '#e6f3fa', null, null, '#cfae74', '#d5e0e8', null, null, null], FUMEE = '#e4e6e8';
  const FONDU = 0.5, FONDU_AIR = 1.25; // secondes : les deux tiers du changement de couleur se font dans ce temps. En l'air, les pneus redeviennent noirs plus lentement que sur la route
  const TRACES = 12000, GRAINS = 3000, SUIVIES = 24; // morceaux de trace et bouffées gardés ; SUIVIES : combien de voitures en laissent à la fois, à peu près. Toute une foule ferait un mur de fumée et une route noire
  const LARGE = 0.17, PAS = 1, TROU = 8; // demi-largeur d'une trace, longueur d'un morceau, et saut au-delà duquel elle s'interrompt (m)
  const DUREE = 25; // secondes avant qu'une trace s'efface

  // Le sol sous les pneus, numéro dans SOLS : celui de la route, d'une route à part, ou l'herbe du terrain.
  const solSous = (v, p) => { if (v.mou >= 0.5) return HERBE; const q = v.herbe ? v.annexe : p; return q && q.sols ? q.sols[v.herbe ? v.iAnnexe : v.idx] : 0; };
  // Ce point du sol est-il sur la route dessinée, bordures comprises ? Les roues portent encore un peu après le bord d'un tremplin (T.levre, sim.js), et une roue peut être dans l'herbe quand les autres sont sur la route : pas de trace là.
  const surRoute = (v, p, x, y, z) => { const sur = (q, i) => { if (q.looping && q.looping[i]) return Math.abs(S.lateral(q, i, x, y, z)) + LARGE <= q.demi[i] + S.BORDURE; const T = S.surface(q, i, x, z), k = T.i; return T.plein && Math.abs(q.ch && q.ch[k] < 1 ? S.lateral(q, k, x, y, z) : T.e) + LARGE <= q.demi[k] + S.BORDURE; }; return v.herbe ? !v.annexe || sur(v.annexe, v.iAnnexe) : sur(p, v.idx) || !!v.annexe && sur(v.annexe, v.iAnnexe); };
  // De 0 (elle roule droit, ou tourne sans glisser) à 1 (en plein dérapage) : l'angle entre son nez et là où elle va, ou depuis combien de temps elle freine fort en tournant (v.charge), ce qui lance le dérapage.
  // À 130 km/h, un dérapage de la personne ne met la voiture de travers que de 1 à 3 degrés : l'angle seul ne suffit pas. Le volant seul ne compte jamais : aux touches il est toujours à fond, même presque en ligne droite.
  const derape = v => Math.max(S.borne((Math.abs(v.glisse) - 0.01) / 0.06, 0, 1), 0.8 * S.borne((v.charge - 0.1) / 0.3, 0, 1));
  const patine = v => S.borne((Math.abs(v.glisse) - 0.35) / 0.3, 0, 1); // sur la glace, où elle est toujours un peu de travers : à partir de 20 degrés
  // v.sale : couleur sur les pneus, déjà multipliée par sa part (4e nombre). Ainsi d'un sol à l'autre, ou vers la route, le fondu est direct.
  const salir = (v, but, dt, fondu = FONDU) => { const s = v.sale ||= new Float32Array(4), k = 1 - Math.exp(-dt / fondu); for (let i = 0; i < 4; i++) s[i] += ((but ? but[i] : 0) - s[i]) * k; };

  // Une liste qui tourne en rond dans la mémoire de la carte graphique : le plus récent remplace le plus ancien, seul ce qui a changé est envoyé, et seul ce qui a déjà servi est dessiné.
  class Anneau {
    constructor(geo, taille, sommets, champs) { this.geo = geo; this.taille = taille; this.sommets = sommets; this.a = {}; for (const [k, n] of Object.entries(champs)) { const a = this.a[k] = new THREE.BufferAttribute(new Float32Array(taille * sommets * n), n); a.usage = THREE.DynamicDrawUsage; geo.setAttribute(k, a); } this.vider(); }
    vider() { this.i = this.de = this.nb = this.pleins = 0; this.geo.setDrawRange(0, 0); }
    suivant() { const i = this.i; if (!this.nb) this.de = i; this.nb++; this.pleins = Math.max(this.pleins, i + 1); this.i = (i + 1) % this.taille; return i * this.sommets; }
    envoyer() { if (!this.nb) return; this.geo.setDrawRange(0, this.pleins * (this.sommets === 4 ? 6 : 1)); const tout = this.de + this.nb > this.taille; for (const a of Object.values(this.a)) { const n = a.itemSize * this.sommets; a.updateRange.offset = tout ? 0 : this.de * n; a.updateRange.count = tout ? -1 : this.nb * n; a.needsUpdate = true; } } // nb revient à 0 une fois l'image dessinée
  }

  class Effets {
    constructor(scene, bruit) {
      const lin = (c, a = 1) => { const q = new THREE.Color(c); return [q.r * a, q.g * a, q.b * a, a]; };
      this.pneus = PNEUS.map(q => q && lin(...q)); this.poussiere = POUSSIERE.map(c => c && lin(c)); this.fumee = lin(FUMEE); this.h = { value: 0 }; this.haut = { value: 1 }; this.t = 0; this.nb = 0; this.q = new THREE.Vector3(); this.P = {};
      const gt = new THREE.BufferGeometry(), index = new Uint32Array(TRACES * 6), bord = new Float32Array(TRACES * 4); for (let i = 0; i < TRACES; i++) { index.set([0, 1, 2, 1, 3, 2].map(k => i * 4 + k), i * 6); bord.set([-1, 1, -1, 1], i * 4); }
      gt.setIndex(new THREE.BufferAttribute(index, 1)); gt.setAttribute('bord', new THREE.BufferAttribute(bord, 1)); this.traces = new Anneau(gt, TRACES, 4, { position: 3, force: 1, ne: 1 });
      const mt = new THREE.Mesh(gt, new THREE.ShaderMaterial({ uniforms: { h: this.h }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
        vertexShader: `attribute float bord,force,ne;uniform float h;varying float b,f;void main(){vec4 m=viewMatrix*vec4(position,1.);b=bord;f=force*(1.-smoothstep(${(DUREE * 0.6).toFixed(1)},${DUREE.toFixed(1)},h-ne))*(1.-smoothstep(250.,600.,-m.z));gl_Position=projectionMatrix*m;}`,
        fragmentShader: 'varying float b,f;void main(){float a=.5*abs(f)*(1.-smoothstep(.55,1.,abs(b)));if(a<.004)discard;gl_FragColor=vec4(f<0.?vec3(.12,.3,.45):vec3(.012,.012,.014),a);}' }));
      const gg = new THREE.BufferGeometry(); this.grains = new Anneau(gg, GRAINS, 1, { position: 3, vitesse: 3, teinte: 4, ne: 1, vie: 1 });
      const mg = new THREE.Points(gg, new THREE.ShaderMaterial({ uniforms: { h: this.h, haut: this.haut }, transparent: true, depthWrite: false,
        // Une bouffée grossit, ralentit et s'efface. Sa profondeur est avancée de son rayon : elle ne se coupe pas net sur le sol.
        vertexShader: `attribute vec3 vitesse;attribute vec4 teinte;attribute float ne,vie;uniform float h,haut;varying vec4 c;varying float g;
          void main(){float a=(h-ne)/vie;g=fract(ne*7.31+position.x);if(a>=1.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
            vec4 m=viewMatrix*vec4(position+vitesse*vie*(1.-exp(-2.*a))*.5,1.);float r=mix(.4,1.5,sqrt(a));
            c=vec4(teinte.rgb,teinte.a*smoothstep(0.,.06,a)*(1.-a)*(1.-a)*smoothstep(2.,6.,-m.z));
            gl_Position=projectionMatrix*m;gl_PointSize=min(r*haut*projectionMatrix[1][1]/-m.z,600.);vec4 q=projectionMatrix*vec4(m.xy,min(m.z+r,-1.1),1.);gl_Position.z=q.z/q.w*gl_Position.w;}`,
        fragmentShader: `varying vec4 c;varying float g;${bruit}
          void main(){vec2 p=gl_PointCoord*2.-1.;float a=c.a*(1.-smoothstep(.1,1.,length(p)+.5*(bruit(p*2.2+g*40.)-.5)));if(a<.004)discard;gl_FragColor=vec4(c.rgb*mix(1.1,.75,gl_PointCoord.y),a);
            #include <tonemapping_fragment>
            #include <encodings_fragment>
          }` }));
      mt.onAfterRender = () => { this.traces.nb = 0; }; mg.onAfterRender = () => { this.grains.nb = 0; }; this.objets = [mt, mg]; this.objets.forEach((o, i) => { o.frustumCulled = false; o.renderOrder = 2 + i; scene.add(o); });
    }
    montrer(oui) { for (const o of this.objets) o.visible = oui; }
    vider() { this.traces.vider(); this.grains.vider(); this.monde = null; }
    avancer(vue, monde, ordre, f) { // vue : la Scene3D, qui sait où une voiture est affichée
      const t = monde.t - (1 - f) * S.DT, dt = monde === this.monde ? Math.max(0, t - this.t) : 0, p = monde.piste; this.monde = monde; this.t = t; this.h.value += dt; this.haut.value = vue.r.domElement.height; this.montrer(true);
      if (!dt) return; const un = 2 ** Math.max(0, Math.ceil(Math.log2(this.nb / SUIVIES))); this.nb = 0; // une voiture sur `un` laisse des traces
      ordre.forEach((v, rang) => {
        if (v.vol || v.mort) { if (!v.mort) salir(v, null, dt, FONDU_AIR); v.traine = null; return; }
        const sol = solSous(v, p), glace = !!sol && !!S.SOLS[sol].libre, nuage = sol ? this.poussiere[sol] : this.fumee, but = !nuage || Math.abs(v.v) < 4 ? 0 : glace ? patine(v) : sol ? Math.min(1, Math.abs(v.v) / 30) : derape(v); salir(v, this.pneus[sol], dt);
        v.patine = (v.patine || 0) + (but - (v.patine || 0)) * (1 - Math.exp(-dt / 0.12)); const force = nuage && v.patine > 0.04 ? v.patine : 0; // adouci : elles naissent et s'éteignent peu à peu
        if (!force || dt > 0.25) { v.traine = null; return; } this.nb++; if (rang && !v.humain && v.id % un) { v.traine = null; return; }
        this.rouler(vue, v, monde, f, dt, force, nuage, !sol || glace, glace);
      });
      this.traces.envoyer(); this.grains.envoyer();
    }
    rouler(vue, v, monde, f, dt, force, nuage, gomme, glace) { // les deux roues arrière d'une voiture ; gomme : elle marque le sol ; glace : des rayures bleues au lieu de noires (force négative dans les traces)
      const P = vue.place(v, f, monde, this.P), q = this.q; vue.orienter(v, v.pa + (v.a - v.pa) * f, f); const n = vue.haut, T = v.traine ||= [null, null];
      v.bouffees = (v.bouffees || 0) + dt * (gomme ? 26 : 40) * force; const nb = Math.floor(v.bouffees); v.bouffees -= nb; // autant de bouffées pour chaque roue
      for (const c of [0, 1]) {
        const [u, w] = S.ROUES[2 + c], vide = v.sol[8 + c * 4]; if (vide > 0.3) { T[c] = null; continue; }
        q.set(-u, 0, w).applyQuaternion(vue.q); const x = P.x + q.x - n.x * vide, y = P.y + q.y - n.y * vide, z = P.z + q.z - n.z * vide; if (gomme && !surRoute(v, monde.piste, x, y, z)) { T[c] = null; continue; } q.set(LARGE, 0, 0).applyQuaternion(vue.q);
        for (let k = 0; k < nb; k++) this.bouffee(v, x, y, z, n, dt, force, nuage, gomme);
        if (!gomme) continue;
        const ici = [x - q.x + n.x * 0.03, y - q.y + n.y * 0.03, z - q.z + n.z * 0.03, x + q.x + n.x * 0.03, y + q.y + n.y * 0.03, z + q.z + n.z * 0.03, glace ? -force : force], la = T[c], d = la ? Math.hypot(ici[0] - la[0], ici[1] - la[1], ici[2] - la[2]) : Infinity;
        if (d < PAS) continue; if (d > TROU) { ici[6] = 0; T[c] = ici; continue; } // une trace commence et finit en douceur
        const k = this.traces.suivant(), A = this.traces.a; A.position.array.set(la.slice(0, 6), k * 3); A.position.array.set(ici.slice(0, 6), k * 3 + 6); A.force.array.set([la[6], la[6], ici[6], ici[6]], k); A.ne.array.fill(this.h.value, k, k + 4); T[c] = ici;
      }
    }
    bouffee(v, x, y, z, n, dt, force, nuage, gomme) {
      const A = this.grains.a, k = this.grains.suivant(), h = () => Math.random() - 0.5, r = Math.random() * dt, haut = gomme ? 0.9 : 1.3; // r : semées le long du chemin parcouru depuis l'image d'avant
      A.position.array.set([x - v.ux * r + h() * 0.3 + n.x * 0.25, y - v.uy * r + n.y * 0.25, z - v.uz * r + h() * 0.3 + n.z * 0.25], k * 3); A.vitesse.array.set([v.ux * 0.12 + n.x * haut + h(), v.uy * 0.12 + n.y * haut + h() * 0.4, v.uz * 0.12 + n.z * haut + h()], k * 3);
      A.teinte.array.set([nuage[0], nuage[1], nuage[2], (gomme ? 0.42 : 0.4) * force], k * 4); A.ne.array[k] = this.h.value; A.vie.array[k] = (gomme ? 0.9 : 1.2) * (0.8 + Math.random() * 0.5);
    }
  }
  G.Effets = { Effets, solSous, surRoute, derape, patine, salir, PNEUS, POUSSIERE, FONDU }; if (typeof module !== 'undefined') module.exports = G.Effets;
})(typeof window !== 'undefined' ? window : globalThis);
