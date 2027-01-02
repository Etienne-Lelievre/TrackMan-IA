/* La vue 3D : stade, circuit, voitures. Ne décide de rien, elle dessine le Monde de sim.js. */
'use strict';
(function () {
  // Les couleurs écrites en #hex sont celles de l'écran ; la lumière se calcule en linéaire.
  const style = THREE.Color.prototype.setStyle; THREE.Color.prototype.setStyle = function (s) { style.call(this, s); return this.convertSRGBToLinear(); };
  const SOLEIL = new THREE.Vector3(-190, 114, 120).normalize(), HORIZON = '#d9dce6';
  const MAX = 1000, FANTOMES = 30, V3 = THREE.Vector3;
  const coul = c => new THREE.Color(c), S = Sim;
  const hasard = x => () => (x = (x * 16807) % 2147483647) / 2147483647; // toujours le même décor pour un circuit

  const image = c => { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
  const BITUME = 'vec3 teinte=diffuseColor.rgb;diffuseColor.rgb*=.86+.16*bruit(q*.35)+.12*bruit(q*1.7);if(pres>0.)diffuseColor.rgb+=teinte*pres*.16*(bruit(q*14.)-.5);'; // le grain de la route
  // L'herbe, la même dans le stade et dehors : damier de tonte de 16 m, nuances et brins de près. Chaque motif se fond au loin quand il devient plus petit qu'un pixel, sinon il scintille ; là où il ne se voit plus, il n'est pas calculé.
  const HERBE = '#5f8f3c', TONTE = `
        vec2 c=q/16.,t=step(.5,fract(c*.5)),w=fwidth(c);float g=max(w.x,w.y),damier=mix(abs(t.x-t.y),.5,smoothstep(.5,1.2,g));
        vec3 n=vec3(.5,.5,.6);if(g*.21<1.)n=mix(vec3(bruit(q*.021),bruit(q*.11),bruit(q*.013+4.)),n,smoothstep(.4,1.,g*vec3(.34,1.8,.21)));
        float brins=0.;if(pres>0.)brins=pres*.5*(bruit(q*vec2(5.,2.2))*.6+bruit(q*13.)*.4-.5);
        diffuseColor.rgb*=mix(.84,1.08,damier)*(.8+.28*n.x+.16*n.y+brins);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.22,1.06,.72),smoothstep(.45,.9,n.z)*.5);`;
  // mod : loin du centre, les grands nombres manquent de précision et le grain devient un quadrillage.
  const BRUIT = `float hach(vec2 p){p=mod(p,1024.);p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float bruit(vec2 p){
#ifdef LEGER
return .5;
#endif
vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hach(i),hach(i+vec2(1,0)),f.x),mix(hach(i+vec2(0,1)),hach(i+vec2(1,1)),f.x),f.y);}`;
  let leger = false; // le mode performance, voir alleger()
  const PROFIL = [[0.3, 0], [0.42, S.BARRIERE.haut - 0.12], [0.55, S.BARRIERE.haut], [1.48, S.BARRIERE.haut], [1.6, S.BARRIERE.haut - 0.12], [1.6, 0]]; // coupe d'une barrière : distance au bord de la route, hauteur
  // Ajoute du grain à une matière d'après la position dans le monde ; code : GLSL qui modifie diffuseColor.
  // oeil : la caméra, tirée de viewMatrix, car three.js ne remplit pas cameraPosition pour les matières Lambert et Basic.
  function grain(mat, cle, code, uni = {}, fin = '') { // fin : GLSL qui modifie la couleur finale, gl_FragColor
    mat.customProgramCacheKey = () => cle + (leger ? '-leger' : '');
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMonde=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (leger ? '#define LEGER\n' : '') + 'varying vec3 vMonde;\n' + Object.keys(uni).map(k => `uniform vec4 ${k};`).join('') + BRUIT).replace('#include <color_fragment>', `#include <color_fragment>\n{vec2 q=vMonde.xz;vec3 oeil=-viewMatrix[3].xyz*mat3(viewMatrix);float pres=1.-smoothstep(40.,220.,distance(oeil,vMonde));${code}}`).replace('#include <fog_fragment>', `{vec3 oeil=-viewMatrix[3].xyz*mat3(viewMatrix);${fin}}`);
    };
    return mat;
  }

  // Couleurs de ce qu'on pose sur la route. PLAQUES : dans l'ordre des motifs de matTurbo. Bandeau bleu : un obstacle fixe ; jaune : il bouge ou renvoie la voiture.
  const PLAQUES = { turbo: '#f25500', super: '#c4101e', reacteur: '#0b7f93', moteur: '#2b343c', freins: '#a8326b', volant: '#5d3a9b', regule: '#1d5fb8', ralenti: '#8a6410', reinit: '#1f7d3c' }, GENRES = Object.keys(PLAQUES), JAUNE = '#f0ae10', BETON = '#c2c5c3', BLEU = '#1769c2';
  const SOLS = [null, null, '#9c6a3c', '#c4e9f7', '#4a3a26', '#4f8a3a', '#d8bd85', '#eef3f6', '#2f86b5', '#b98a54', '#4a3fa8'];

  const TROUEE = 'if(vise.w>0.){vec3 d=vise.xyz-oeil,r=vMonde-oeil;float L=length(d),t=dot(r,d)/L;if(t<L-2.&&length(r-d/L*t)<vise.w*(.97+.06*hach(gl_FragCoord.xy)))discard;}'; // ce qui se met entre la caméra et la voiture suivie s'efface, voir vise
  const COUL_CUBES = ['#17804a', '#e9edee', '#262c32', '#d42a22', '#1769c2', '#f0ae10', '#d8bd85']; // la couleur c d'un bloc

  /* ---------- Outils de géométrie ---------- */
  function fusion(liste) { // liste de géométries -> une seule : positions, normales, et pneu (1 sur les pneus, 0 ailleurs)
    const g = liste.map(q => q.index ? q.toNonIndexed() : q), nb = g.reduce((s, q) => s + q.attributes.position.count, 0);
    const pos = new Float32Array(nb * 3), nor = new Float32Array(nb * 3), pneu = new Float32Array(nb); let k = 0;
    for (const q of g) { if (!q.attributes.normal) q.computeVertexNormals(); pos.set(q.attributes.position.array, k); nor.set(q.attributes.normal.array, k); if (q.attributes.pneu) pneu.fill(1, k / 3, k / 3 + q.attributes.position.count); k += q.attributes.position.count * 3; }
    const r = new THREE.BufferGeometry();
    r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('pneu', new THREE.BufferAttribute(pneu, 1));
    return r;
  }
  // Beaucoup de facettes à quatre coins dans une seule liste, prête pour la carte graphique : place, normale, couleur, et l'image si uv. Quatre points par facette au lieu de six.
  class Tas {
    constructor(uv) { this.uv = uv; this.pas = uv ? 11 : 9; this.n = 0; this.t = new Float32Array(this.pas * 4096); }
    facette(a, b, d, f, c, N, e = c, T) { // les coins a, b puis d, f ; N : leurs quatre normales, sinon celle de la facette ; c : couleur de a et b, e : de d et f ; T : [u, v] des quatre coins
      let t = this.t, k = this.n * 4 * this.pas; if (k + 4 * this.pas > t.length) { this.t = new Float32Array(t.length * 2); this.t.set(t); t = this.t; } this.n++;
      if (!N) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = d[0] - a[0], v = d[1] - a[1], w = d[2] - a[2], n = [y * w - z * v, z * u - x * w, x * v - y * u], l = Math.hypot(...n) || 1; n.forEach((q, i) => { n[i] = q / l; }); N = [n, n, n, n]; }
      for (let i = 0; i < 4; i++) {
        const p = i === 0 ? a : i === 1 ? b : i === 2 ? d : f, n = N[i], q = i < 2 ? c : e;
        t[k++] = p[0]; t[k++] = p[1]; t[k++] = p[2]; t[k++] = n[0]; t[k++] = n[1]; t[k++] = n[2]; t[k++] = q.r; t[k++] = q.g; t[k++] = q.b; if (T) { t[k++] = T[i][0]; t[k++] = T[i][1]; }
      }
    }
    forme() {
      const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(this.t.slice(0, this.n * 4 * this.pas), this.pas), I = new (this.n > 16000 ? Uint32Array : Uint16Array)(this.n * 6);
      for (let i = 0, k = 0; i < this.n * 4; i += 4) { I[k++] = i; I[k++] = i + 1; I[k++] = i + 2; I[k++] = i + 1; I[k++] = i + 3; I[k++] = i + 2; }
      for (const [nom, n, o] of [['position', 3, 0], ['normal', 3, 3], ['color', 3, 6], ...(this.uv ? [['uv', 2, 9]] : [])]) g.setAttribute(nom, new THREE.InterleavedBufferAttribute(b, n, o)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
    }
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
  const MODELES = Object.fromEntries(Voitures.noms.map(n => [n, () => Voitures.construire(n, leger)])); // les formes sont dans voitures.js

  /* ---------- Roues ---------- */
  // Elles tournent et braquent sur la carte graphique : toute la foule reste en un seul dessin, et la jante est peinte sans triangle de plus. Pour chaque voiture, sale : la couleur du sol sur ses pneus (v.sale, effets.js) ;
  // tour : la distance roulée (m), l'angle des roues avant, et le flou des branches. À pleine vitesse, une roue avancerait de plus d'une branche par image et semblerait tourner à l'envers : on la montre plus lente (v.roule), et un peu floue.
  function rouler(geo, nb) { // geo : une forme de voitures.js ou d'un .glb ; rend sa copie pour nb voitures
    const g = new THREE.BufferGeometry(), a = (nom, n) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(nb * n), n); g.setAttribute(nom, q); return q; }; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
    const sale = a('sale', 4), tour = a('tour', 3);
    return { geo: g, mettre(k, v) { if (v.sale) sale.array.set(v.sale, k * 4); else sale.array.fill(0, k * 4, k * 4 + 4); const t = tour.array, i = k * 3; t[i] = v.roule || 0; t[i + 1] = -0.4 * (v.braque || 0); t[i + 2] = 0.7 * S.borne((Math.abs(v.v) - 10) / 30, 0, 1); }, envoyer() { sale.needsUpdate = tour.needsUpdate = true; } };
  }
  function pneus(mat, jante = [0, 0, 0, 0]) { // jante : voir voitures.js. Un .glb n'a que la couleur de ses pneus : sans jante ni pivot, rien n'y tourne.
    mat.customProgramCacheKey = () => 'pneus'; mat.onBeforeCompile = s => {
      s.uniforms.dessin = { value: new THREE.Vector4(...jante) };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute float pneu;attribute vec4 sale;attribute vec3 tour,jante,pivot;varying vec4 vSale;varying vec3 vPneu,vJante;varying vec2 vTour;
        mat2 braque(){float a=pneu*step(.01,pivot.y)*tour.y,c=cos(a),s=sin(a);return mat2(c,-s,s,c);}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.xz=braque()*objectNormal.xz;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz=pivot.xy+braque()*(transformed.xz-pivot.xy);vSale=sale*pneu;vPneu=position;vJante=jante;vTour=vec2(pneu*tour.x/max(pivot.z,.1),tour.z);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSale;varying vec3 vPneu,vJante;varying vec2 vTour;uniform vec4 dessin;' + BRUIT).replace('#include <color_fragment>', `#include <color_fragment>
        float gomme=1.;if(vJante.z>.5){
          float r=length(vJante.xy),a=atan(vJante.y,vJante.x)+vTour.x,f=vTour.y,p=fwidth(r)+.004;
          if(vJante.z>1.5)diffuseColor.rgb*=1.+1.1*(1.-f)*smoothstep(.4,.46,abs(fract(a*3.1831)-.5)); // vingt marques en travers du pneu
          else{ // la face : un liseré en deux arcs, puis la jante, son bord, ses branches et son moyeu
            float n=dessin.x,R=dessin.y,q=abs(fract(a*n/6.28318)-.5)*6.28318/n*r,b=mix(1.-smoothstep(dessin.z-p,dessin.z+p,q),min(1.,dessin.z*n/3.14/max(r,.05)),f);
            vec3 j=mix(vec3(.012),vec3(.52,.54,.57),max(max(b,1.-smoothstep(.16,.16+p,r)),smoothstep(R-.07-p,R-.07,r)));if(r<.07)j=vec3(.05);
            float m=step(.5,dessin.w)*smoothstep(.79-p,.79,r)*(1.-smoothstep(.84,.84+p,r))*mix(smoothstep(.1,.14,abs(fract(a*.31831)-.5)),.75,f);
            gomme=smoothstep(R,R+p,r);diffuseColor.rgb=mix(j,mix(diffuseColor.rgb,dessin.w>1.5?vec3(.75,.75,.72):vec3(.85,.42,.02),m),gomme);
          }}
        {vec4 q=vSale*gomme*(.7+.6*bruit(vPneu.yz*9.+vPneu.x*5.));diffuseColor.rgb=diffuseColor.rgb*(1.-q.a)+q.rgb;}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vJante.z<-.5)roughnessFactor=.1;'); // les vitres
    }; return mat;
  }

  /* ---------- Poste de pilotage, pour la vue pilote (x+ est à gauche du pilote) ---------- */
  const barre = (a, b, r, r2 = r) => { // tube entre deux points
    const A = new V3(...a), d = new V3(...b).sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), 10);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize()))); g.translate(A.x + d.x / 2, A.y + d.y / 2, A.z + d.z / 2); return g;
  };
  const gantRond = (a, b, c, x, y, z) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(a, b, c); g.translate(x, y, z); return g; };
  // plat : volant de course, avec l'écran dessus ; oeil : la tête du pilote ; volant : son centre ; sombre : ce qui entoure le pilote, en plus du modèle vu de dedans (voitures.js).
  // Un modèle importé prend le poste de la GT : on ne sait pas où est le siège dans un .glb.
  const POSTES = {
    formule: () => ({ plat: true, oeil: [0, 1.15, -0.45], volant: [0, 0.92, 0.1],
      sombre: [boite(0.62, 0.03, 1.1, 0, 0.74, -0.2), boite(0.5, 0.1, 0.3, 0, 0.8, 0.42, 0.8)], miroirs: [] }),
    retro: () => ({ plat: true, oeil: [0, 1.13, -0.3], volant: [0, 0.89, 0.24],
      sombre: [boite(0.72, 0.03, 1.1, 0, 0.71, -0.1), boite(0.56, 0.1, 0.25, 0, 0.83, 0.5, 0.8)], miroirs: [[0.55, 0.98, 0.372, 0.14, 0.075], [-0.55, 0.98, 0.372, 0.14, 0.075]] }),
    origine: () => ({ plat: true, oeil: [0, 1.1, -0.2], volant: [0, 0.87, 0.36],
      sombre: [boite(0.72, 0.03, 1.2, 0, 0.725, 0), barre([0.42, 0.8, 0.5], [0.6, 0.86, 0.55], 0.012), barre([-0.42, 0.8, 0.5], [-0.6, 0.86, 0.55], 0.012),
        ...[1, -1].flatMap(s => [barre([s * 0.25, 0.6, 1.3], [s * 0.8, 0.46, 1.58], 0.018), barre([s * 0.2, 0.6, 1.75], [s * 0.8, 0.46, 1.62], 0.018)])],
      miroirs: [[0.66, 0.87, 0.51, 0.17, 0.08], [-0.66, 0.87, 0.51, 0.17, 0.08]] }),
    gt: () => ({ oeil: [0.3, 1.07, -0.34], volant: [0.3, 0.86, 0.2],
      sombre: [boite(1.5, 0.02, 2.2, 0, 0.64, -0.5), boite(1.3, 0.12, 0.5, 0, 0.85, 0.6, 0.9), boite(0.4, 0.08, 0.22, 0.3, 0.93, 0.54), ...[1, -1].map(s => boite(0.07, 0.1, 1.5, s * 0.76, 0.88, -0.1)), boite(0.22, 0.06, 0.03, -0.02, 1.15, 0.11)],
      miroirs: [[0.93, 0.965, 0.47, 0.16, 0.1], [-0.93, 0.965, 0.47, 0.16, 0.1], [-0.02, 1.15, 0.092, 0.2, 0.048]] }),
    camion: () => ({ oeil: [0.48, 1.73, 0.92], volant: [0.48, 1.42, 1.5],
      sombre: [boite(1.7, 0.02, 1.2, 0, 1.08, 1.35), barre([0.48, 1.41, 1.52], [0.48, 1.3, 1.8], 0.03), boite(1.8, 0.3, 0.5, 0, 1.24, 1.925), boite(0.5, 0.12, 0.2, 0.48, 1.45, 1.85), ...[1, -1].flatMap(s => [boite(0.07, 0.1, 1.2, s * 0.94, 1.34, 1.45), barre([s * 0.94, 1.3, 1.02], [s * 0.88, 2.1, 1.02], 0.05)])],
      miroirs: [[1.1, 1.725, 2.155, 0.15, 0.42], [-1.1, 1.725, 2.155, 0.15, 0.42]] })
  };
  class Poste {
    constructor(nom) {
      const d = POSTES[nom](), G = this.g = new THREE.Group(), mat = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, envMapIntensity: 0.45, ...o }), mettre = (geo, m, ou = G) => { const q = new THREE.Mesh(geo, m); ou.add(q); return q; };
      const noir = mat('#1b2024'), gant = mat('#e9ecee'), manche = mat('#c9261d'); this.oeil = d.oeil; this.peinture = mat('#ffffff', { roughness: 0.34, envMapIntensity: 0.4 });
      const dedans = Voitures.construire(nom, leger, true), un = (geo, m) => { const q = new THREE.InstancedMesh(geo, m, 1); q.setMatrixAt(0, new THREE.Matrix4()); q.castShadow = true; q.frustumCulled = false; G.add(q); }; // une foule d'une seule voiture, pour que ses roues tournent pareil
      this.peinture.vertexColors = true; mettre(dedans.peinture, this.peinture).castShadow = true; this.roues = rouler(dedans.sombre, 1); un(this.roues.geo, pneus(mat('#ffffff', { vertexColors: true }), dedans.jante)); mettre(fusion(d.sombre), noir);
      for (const [x, y, z, l, h] of d.miroirs) { const m = mettre(new THREE.PlaneGeometry(l, h), mat('#dfe8ee', { roughness: 0.08, metalness: 1, envMapIntensity: 1 })); m.position.set(x, y, z); m.rotation.y = Math.PI; }
      // Volant, incliné vers le pilote, avec son écran et ses mains
      const pied = new THREE.Group(), v = this.volant = new THREE.Group(); pied.position.set(...d.volant); pied.rotation.x = 0.3; pied.add(v); G.add(pied); this.pied = pied;
      const plat = d.plat, R = this.R = plat ? 0.14 : nom === 'camion' ? 0.2 : 0.17;
      mettre(fusion(plat ? [boite(0.24, 0.13, 0.03, 0, 0, 0), barre([R, -0.06, 0], [R, 0.07, 0], 0.017), barre([-R, -0.06, 0], [-R, 0.07, 0], 0.017), barre([-R, 0.066, 0], [R, 0.066, 0], 0.013), barre([-R, -0.06, 0], [R, -0.06, 0], 0.013)]
        : [new THREE.TorusGeometry(R, 0.016, 10, 40), boite(R * 2, 0.035, 0.015, 0, 0, 0), boite(0.035, R, 0.015, 0, -R / 2, 0), boite(0.09, 0.08, 0.03, 0, 0, 0)]), noir, v);
      const c = this.toile = document.createElement('canvas'); c.width = 256; c.height = 128; this.image = image(c);
      const e = mettre(new THREE.PlaneGeometry(plat ? 0.17 : 0.18, plat ? 0.085 : 0.09), new THREE.MeshBasicMaterial({ map: this.image, toneMapped: false }), plat ? v : G); e.rotation.y = Math.PI;
      if (plat) e.position.z = -0.017; else { e.position.set(d.volant[0], d.volant[1] + (nom === 'camion' ? 0.07 : 0.085), d.volant[2] + (nom === 'camion' ? 0.23 : 0.2)); } // GT et camion : l'écran est derrière le volant
      this.bras = [1, -1].map(s => {
        const main = mettre(fusion([gantRond(0.034, 0.052, 0.044, 0, 0, -0.008), gantRond(0.034, 0.016, 0.018, -s * 0.028, 0.034, -0.032)]), gant, v); main.position.set(s * R, 0.01, 0);
        const g = new THREE.CylinderGeometry(0.03, 0.045, 1, 12); g.translate(0, 0.5, 0); return { s, bras: mettre(g, manche), coude: new V3(d.oeil[0] + s * 0.27, d.volant[1] - 0.24, d.oeil[2] + 0.16) };
      });
      this.angle = 0; this.t = new V3(); this.haut = new V3(0, 1, 0);
    }
    regler(v, vMax, k) { // volant, bras, roues avant et écran suivent les commandes de la voiture
      this.angle += (v.volant - this.angle) * k; this.volant.rotation.z = this.angle * 1.05; this.pied.updateMatrix(); this.volant.updateMatrix();
      for (const b of this.bras) { const t = this.t.set(b.s * this.R, -0.02, -0.03).applyMatrix4(this.volant.matrix).applyMatrix4(this.pied.matrix).sub(b.coude), l = t.length(); b.bras.position.copy(b.coude); b.bras.scale.y = l; b.bras.quaternion.setFromUnitVectors(this.haut, t.divideScalar(l)); }
      const km = Math.round(v.v * 3.6), feux = Math.round(S.borne(v.v / vMax, 0, 1) * 10), gaz = Math.round(v.gaz * 10), cle = km + '/' + feux + '/' + gaz; if (cle === this.cle) return; this.cle = cle;
      const x = this.toile.getContext('2d'); x.fillStyle = '#0a1116'; x.fillRect(0, 0, 256, 128); for (let i = 0; i < 10; i++) { x.fillStyle = i >= feux ? '#26333b' : i < 5 ? '#27c45a' : i < 8 ? '#ffc81e' : '#f0431e'; x.fillRect(12 + i * 23.6, 8, 19, 13); }
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 74px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillText(Math.abs(km), 128, 66); x.font = '600 20px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillStyle = '#9fb4bf'; x.fillText(km < 0 ? 'R  km/h' : 'km/h', 128, 112);
      x.fillStyle = '#26333b'; x.fillRect(14, 32, 14, 84); x.fillRect(228, 32, 14, 84); const h = Math.abs(gaz) * 8.4; x.fillStyle = gaz < 0 ? '#f0431e' : '#27c45a'; x.fillRect(gaz < 0 ? 14 : 228, 116 - h, 14, h); this.image.needsUpdate = true; // frein à gauche, gaz à droite
    }
  }

  class Scene3D {
    constructor(toile, perf) { // perf : démarre en mode performance
      this.r = new THREE.WebGLRenderer({ canvas: toile, antialias: !perf, powerPreference: 'high-performance' }); this.finesse = 1;
      this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
      const s = this.s = new THREE.Scene();
      s.background = coul(HORIZON);
      this.r.outputEncoding = THREE.sRGBEncoding; this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 0.78;
      this.cam = new THREE.PerspectiveCamera(50, 1, 1, 5e5);
      s.add(this.jour = new THREE.HemisphereLight('#d3d9f2', '#86805f', 0.75));
      const so = this.soleil = new THREE.DirectionalLight('#ffd9ac', 1.95);
      so.castShadow = true; so.shadow.mapSize.set(2048, 2048); so.shadow.bias = -0.0001; so.shadow.normalBias = 0.06;
      s.add(so, so.target);
      this.vise = { value: new THREE.Vector4() }; this.decor(); this.groupePiste = new THREE.Group(); this.groupeStade = new THREE.Group(); this.groupeLibres = new THREE.Group(); s.add(this.groupePiste, this.groupeStade, this.groupeLibres);
      // Rayons de la voiture suivie
      this.lignes = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, toneMapped: false }));
      this.lignes.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 6), 3)); this.lignes.frustumCulled = false;
      this.chocs = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#f0431e', size: 7, sizeAttenuation: false, toneMapped: false }));
      this.chocs.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3)); this.chocs.frustumCulled = false;
      s.add(this.lignes, this.chocs);
      this.vue = { cible: new V3(), cap: 0, lacet: 0, tangage: 0.27, dist: 50, pret: false };
      this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new V3(); this.haut = new V3(); this.nez = new V3(); this.rot = new THREE.Matrix4(); this.un = new V3(1, 1, 1); this.c = new THREE.Color();
      this.effets = new Effets.Effets(s, BRUIT); this.alleger(!!perf); this.modele(MODELES.formule());
    }
    /* Mode performance, pour les PC peu puissants et les téléphones : sans ombres portées, sans grain sur les sols, avec une photo du ciel plus petite, sans fumée ni traces, moins de points calculés, et les voitures hors de l'image ne sont pas dessinées.
       Rien ne change pour la course. Après alleger(), rappeler taille() et modele(). Les matières éclairées se refont seules : three.js voit qu'il y a une ombre de plus ou de moins. */
    alleger(oui) { leger = oui; this.finesse = 1; this.soleil.castShadow = !oui; this.photoCiel(oui ? 'ciel-leger.jpg' : 'ciel.jpg'); this.effets.vider(); this.effets.montrer(!oui); }

    /* Le ciel, façon Trackmania en fin d'après-midi : une image à 360° (dégradé peint, nuages d'une vraie photo) collée sur une demi-sphère (un peu plus, pour couvrir le bord de l'herbe), donc une simple lecture d'image, sans rien calculer. Vue de dedans, elle se lit dans l'autre sens. Le soleil y est à la place de SOLEIL et son bord bas a la couleur HORIZON, où la brume se fond.
       Un dégradé la remplace tant qu'elle n'est pas arrivée, ou si index.html est ouvert sans serveur : le navigateur refuse alors de la donner à la carte graphique. */
    decor() {
      const c = document.createElement('canvas'), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256); c.width = 4; c.height = 256; g.addColorStop(0, '#7589b3'); g.addColorStop(0.7, '#a2b2d0'); g.addColorStop(1, HORIZON); x.fillStyle = g; x.fillRect(0, 0, 4, 256);
      const ciel = this.ciel = new THREE.Mesh(new THREE.SphereGeometry(2400, 64, 33, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: { photo: { value: new THREE.CanvasTexture(c) } },
        vertexShader: 'varying vec2 w;void main(){w=vec2(.5-uv.x,1.-(1.-uv.y)*1.1);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
        fragmentShader: `varying vec2 w;uniform sampler2D photo;void main(){gl_FragColor=sRGBToLinear(texture2D(photo,w));
          #include <encodings_fragment>
          }` }));
      ciel.frustumCulled = false; ciel.renderOrder = 1; // au fond et dessiné en dernier : rien n'est dessiné là où quelque chose le cache
      this.s.add(ciel); this.reflets();
    }
    reflets() { // les reflets du ciel sur les voitures
      const s = new THREE.Scene(), sol = new THREE.Mesh(new THREE.CircleGeometry(500, 24), new THREE.MeshBasicMaterial({ color: '#4d6b3c' })), petit = this.ciel.clone(); petit.position.set(0, 0, 0); petit.scale.setScalar(0.03); sol.rotation.x = -Math.PI / 2; sol.position.y = -4; s.add(petit, sol);
      const g = new THREE.PMREMGenerator(this.r), vieux = this.s.environment; this.s.environment = g.fromScene(s, 0.01, 0.1, 1000).texture; g.dispose(); if (this.vitrine) this.vitrine.environment = this.s.environment; if (vieux) vieux.dispose();
    }
    photoCiel(nom) { // la grande photo, ou la petite en mode performance
      if (this.nomCiel === nom) return; this.nomCiel = nom;
      new THREE.TextureLoader().load(nom, t => {
        if (this.nomCiel !== nom) return t.dispose();
        t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; const u = this.ciel.material.uniforms.photo; u.value.dispose(); u.value = t; this.reflets();
      });
    }

    /* ---------- Piste ---------- */
    // Les matières ne sont pas libérées exprès : three.js jetterait leur programme et le recompilerait à chaque retouche du circuit.
    vider(G) { G.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) if (m.map) m.map.dispose(); }); G.clear(); }
    piste(p, edite) { // edite : pendant l'édition, le stade ne bouge pas tant que le circuit y tient
      this.p = p; this.ySol = p.sol; this.effets.vider(); this.vider(this.groupePiste); this.route(p, this.groupePiste); this.cubes(p, this.groupePiste);
      const b = this.bornes(p), sol = p.sol; this.centre = new V3((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); this.etendue = Math.max(b[2] - b[0], b[3] - b[1]);
      const s = this.bStade, change = !s || b.some((v, i) => v !== s.b[i]); this.stadeVieux = !!edite && change && !!s && b[0] > s.b[0] - 80 && b[1] > s.b[1] - 80 && b[2] < s.b[2] + 80 && b[3] < s.b[3] + 80; if (!edite || change && !this.stadeVieux) this.rangerStade(true); this.groupeStade.position.y = sol - this.bStade.y;
      this.vue.pret = false;
    }
    libres(l) { // les morceaux détachés de l'éditeur ; à appeler avant piste(), qui agrandit le stade pour eux. Un morceau déjà dessiné est gardé. entiere : la route de la course, pendant qu'on en modifie une autre
      for (const G of [...this.groupeLibres.children]) if (!l.includes(G.userData.p)) { this.vider(G); this.groupeLibres.remove(G); } const la = new Set(this.groupeLibres.children.map(G => G.userData.p));
      l.forEach((p, k) => { if (la.has(p)) return; const G = new THREE.Group(); G.userData.p = p; this.route(p, G, p.entiere ? false : 'cp'); G.traverse(o => { if (o.material && !o.material.polygonOffset) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 1 + k % 6 }); }); this.groupeLibres.add(G); }); // un peu en arrière : là où elle croise une autre route à la même hauteur, l'image ne scintille pas
      this.bLibres = l.length ? l.map(p => p.bornes) : null; }
    bornes(p) { return [...(this.bLibres || []), ...[...p.murs, ...p.ronds, ...p.cubes].map(q => [Math.min(q.x, q.x2), Math.min(q.z, q.z2), Math.max(q.x, q.x2), Math.max(q.z, q.z2)])].reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], p.bornes); }
    route(p, G, nu) { // la route et ce qui est posé dessus, dans le groupe G. Rien tant que le terrain est vide. nu : une pièce seule, sans l'élan ni la fuite, avec les arches de checkpoint si nu vaut 'cp'
      if (p.vide) return;
      const i0 = nu ? p.debut : 0, i1 = nu && p.ouvert ? p.fin : p.ouvert ? p.n - 1 : p.n, n = p.n, D = i => p.demi[i], B = i => p.demi[i] + 1.6, moins = f => i => -f(i), dev = i => p.dev ? p.dev[i] : 0, sol = p.sol;
      const raide = i => S.enMur(p, i), lieu3 = (i, e, y) => { if (p.looping && p.looping[i]) { const a = -p.ls[i] * y; return [p.x[i] - p.dz[i] * e + p.dx[i] * a, p.h[i] + p.lc[i] * y, p.z[i] + p.dx[i] * e + p.dz[i] * a]; } const c = p.ch ? p.ch[i] : 1, d = dev(i), u = e * c + y * d; return [p.x[i] - p.dz[i] * u, p.h[i] + y * c - e * d, p.z[i] + p.dx[i] * u]; }; // une route penchée à plus de 60° quelque part, ou un looping : l'épaisseur se compte à angle droit de la route
      const normale = (i, e) => { if (raide(i)) { const a = i ? i - 1 : p.ouvert ? 0 : n - 1, b = i < n - 1 ? i + 1 : p.ouvert ? i : 0, u = lieu3(p.trou[a] ? i : a, e, 0), v = lieu3(p.trou[b] ? i : b, e, 0), T = v.map((q, k) => q - u[k]), R = [-p.dz[i] * p.ch[i], -dev(i), p.dx[i] * p.ch[i]], N = [R[1] * T[2] - R[2] * T[1], R[2] * T[0] - R[0] * T[2], R[0] * T[1] - R[1] * T[0]], l = Math.hypot(...N) || 1; return N.map(q => q / l); }
        const a = i ? i - 1 : p.ouvert ? 0 : n - 1, b = i < n - 1 ? i + 1 : p.ouvert ? i : 0, R = e / p.demi[i], bos = p.bosse && Math.abs(R) < 1, t = Math.tan(p.pente[i]) - (p.dev && !p.trou[a] && !p.trou[b] ? e * (dev(b) - dev(a)) / (2 * p.pas) : 0) + (p.bosse ? (S.bombe(p.bosse[b], p.demi[i], e) - S.bombe(p.bosse[a], p.demi[i], e)) / (2 * p.pas) : 0), d = dev(i) + (bos ? 2 * p.bosse[i] * R / p.demi[i] : 0), l = Math.hypot(t, d, 1); return [(-p.dx[i] * t - p.dz[i] * d) / l, 1 / l, (p.dx[i] * d - p.dz[i] * t) / l]; };
      const pt = (i, e, y) => raide(i) ? lieu3(i, e, y) : [p.x[i] - p.dz[i] * e, p.h[i] + y - e * dev(i) + (p.bosse ? S.bombe(p.bosse[i], p.demi[i], e) : 0), p.z[i] + p.dx[i] * e], bas = i => -1.6 - (p.bosse ? S.bombe(p.bosse[i], p.demi[i], B(i)) : 0); // bas : du bord de la route au bas de sa dalle, qui reste à plat sous une route creuse
      // Un séparateur : là où ses deux routes se recouvrent, à la même hauteur, une seule est dessinée, et aucune n'a ses lignes ni sa bordure sur le bitume de l'autre. dans : ce point est-il sur une autre de ces routes, à `marge` m au moins de son bord ?
      const mere = p.mere, filles = p.branches || [], autres = mere ? [mere] : filles, portee = mere ? null : new Set(filles.flatMap(b => Array.from({ length: b.fourche.vers - b.fourche.de + 5 }, (_, k) => (b.fourche.de + k - 2 + 2 * n) % n)));
      const dans = (q, marge) => autres.some(r => { for (let j = 0; j < r.n; j++) if ((!r.trou || !r.trou[j]) && Math.hypot(r.x[j] - q[0], r.z[j] - q[2]) < r.demi[j] - marge) return true; return false; });
      // La route est coupée en morceaux de 400 m : la carte graphique saute ceux qui sont hors de l'image, ou loin de l'ombre.
      const matiere = () => grain(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, envMapIntensity: 0.35 }), 'route', BITUME), mat = G === this.groupePiste ? this._route ||= matiere() : matiere(); // libres() change celle des autres routes
      let tas = new Tas(); const facette = (a, b, d, f, c, N) => tas.facette(a, b, d, f, c, N), clore = () => { if (!tas.n) return; const m = new THREE.Mesh(tas.forme(), mat); m.receiveShadow = m.castShadow = true; G.add(m); tas = new Tas(); };
      const droit = i => !dev(i) && !(p.bosse && p.bosse[i]) && !raide(i);
      const pan = (c, a, b, d, f, q, N, M) => c > 0 ? facette(a, b, d, f, q, [N, N, M, M]) : facette(b, a, f, d, q, [N, N, M, M]); // à gauche, la facette se retourne : vue de dehors, elle doit prendre la lumière
      const gris = coul('#5a5d62'), gomme = coul('#484b50'), beton = coul('#c2c5c3'), flanc = coul('#7b858b'), blanc = coul('#ffffff'), creme = coul('#e9edee'), clair = coul('#8f9599'), vert = coul('#1f8a4c'), rouge = coul('#d42a22');
      const lisse = Float64Array.from(p.courbe, (_, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += p.courbe[(i + k + n) % n]; return s / 13; });
      const vibreur = i => { for (let k = -4; k <= 4; k += 2) if (Math.abs(p.courbe[(i + k + n) % n]) > 0.009) return (i >> 1) & 1 ? rouge : blanc; return null; };
      const ligne = i => S.borne(lisse[i] * D(i) * 52, -D(i) * 0.6, D(i) * 0.6); // trace de gomme, vers l'intérieur des virages
      const terrains = SOLS.map(c => c && coul(c)), dessus = i => p.sols && terrains[p.sols[i]] || gris, force = coul('#9d8cff'), sombre = coul('#332a80'); // sur un sol magnétique : des bandes en travers et deux lignes de force
      // Le dessus de la route est une seule surface, celle sur laquelle roulent les voitures (voir surface dans sim.js). Chaque tronçon est découpé dans sa largeur, là où la couleur change et au moins tous les 2 m :
      // rien n'est posé par-dessus, donc rien ne scintille ni ne dépasse, même en plein dévers. couches : [bord gauche, bord droit, couleur], la dernière gagne ; un bord est fixe ou fonction de i.
      const V = (q, i) => typeof q === 'function' ? q(i) : q;
      // Turbos : les mêmes facettes que la route, repeintes par matTurbo là où la plaque les couvre. lieu : position dans la plaque, en mètres.
      const tp = [], tn = [], tl = [], td = [], tc = [], tg = [], plaque = (q, a, b, d, f, N) => { const v = [a, b, d, b, f, d], w = v.map(c => { const x = c[0] - q.x, z = c[2] - q.z; if (q.raide) { const i = q.i, k = Math.hypot(p.ch[i], dev(i)), C = Math.cos(q.a), N = Math.sin(q.a), u = x * p.dx[i] + z * p.dz[i], t = ((z * p.dx[i] - x * p.dz[i]) * p.ch[i] - (c[1] - S.lieu(p, i, q.e)[1]) * dev(i)) / k; return [t * C - u * N, u * C + t * N]; } return [z * q.dx - x * q.dz, x * q.dx + z * q.dz]; }); if (w.every(c => c[0] > q.l) || w.every(c => c[0] < -q.l) || w.every(c => c[1] > q.long) || w.every(c => c[1] < -q.long)) return; for (let k = 0; k < 6; k++) { tp.push(...v[k]); tl.push(...w[k]); tn.push(...N[[0, 1, 2, 1, 3, 2][k]]); td.push(q.l, q.long); tc.push(...fonds[q.t]); tg.push(GENRES.indexOf(q.t)); } }, fonds = Object.fromEntries(GENRES.map(k => [k, coul(PLAQUES[k]).toArray()]));
      for (let i = i0; i < i1; i++) {
        const s = (i + 1) % n; if ((i - i0) % 200 === 199) clore(); if (p.trou[i] || p.trou[s]) continue;
        const couches = [[moins(B), B, beton], [moins(D), D, dessus(i)]], vib = vibreur(i);
        if (!(p.sols && p.sols[i])) couches.push([j => ligne(j) - 1.5, j => ligne(j) + 1.5, gomme]);
        if (p.sols && S.SOLS[p.sols[i]] && S.SOLS[p.sols[i]].aimant) { if (i % 6 < 3) couches[1][2] = sombre; for (const c of [-0.55, 0.55]) couches.push([j => c * D(j) - 0.3, j => c * D(j) + 0.3, force]); }
        const bombe = p.bosse && Math.max(Math.abs(p.bosse[i]), Math.abs(p.bosse[s])) > 0.05, creux = bombe && p.bosse[i] + p.bosse[s] < 0, garde = [0, 1].map(f => p.gardes && p.gardes[f][i]); if (bombe && !(p.sols && p.sols[i])) couches.splice(2, 1, ...(creux ? [[moins(D), j => -0.45 * D(j), clair], [j => 0.45 * D(j), D, clair]] : [[j => -0.42 * D(j), j => 0.42 * D(j), clair]])); // le milieu clair montre la bosse, les côtés clairs montrent le creux
        for (const c of [-1, 1]) { const a = d => j => c * (D(j) + d), paire = (u, v, q) => couches.push(c < 0 ? [a(v), a(u), q] : [a(u), a(v), q]); if (garde[(c + 1) / 2]) { paire(-0.5, 0.4, vert); continue; } paire(-0.4, -0.1, blanc); if (vib) paire(0, 1.2, vib); }
        // plat : dans sa largeur, ce tronçon est tout droit et n'a qu'une normale. Le découper tous les 2 m ne changerait rien, à 2 mm près dans un virage en pente.
        const plat = droit(i) && droit(s) && droit(i ? i - 1 : n - 1) && droit((s + 1) % n) && Math.abs((p.h[s] - p.h[i]) * p.courbe[i]) * B(i) < 0.002, Ni = plat && normale(i, 0), Ns = plat && normale(s, 0);
        const fourche = mere || portee.has(i), trace = fourche ? couches.findIndex(q => q[2] === gomme) : -1; if (trace > 0 && [i, s].some(j => [-1.5, 1.5].some(t => dans(pt(j, ligne(j) + t, 0), 0)))) couches.splice(trace, 1); // les traces de gomme s'arrêtent net avant l'autre route
        const places = couches.map(([a, b, q]) => [V(a, i), V(a, s), V(b, i), V(b, s), q]), bords = places.flatMap(([a, b, c, d]) => [[a, b], [c, d]]), N = plat ? 0 : Math.ceil(B(i) * (bombe ? 2 : 1)); for (let k = 1; k < N; k++) { const t = 2 * k / N - 1; bords.push([t * B(i), t * B(s)]); }
        if (fourche) for (let k = 1; k < 32; k++) { const t = k / 16 - 1; bords.push([t * B(i), t * B(s)]); } bords.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
        const plaques = p.turbos && p.turbos[i] || [];
        for (let k = 0, a = bords[0]; k < bords.length - 1; k++) {
          const b = [Math.max(a[0], bords[k + 1][0]), Math.max(a[1], bords[k + 1][1])], m = (a[0] + b[0]) / 2, o = (a[1] + b[1]) / 2; if (b[0] - a[0] + b[1] - a[1] < 0.02) continue;
          let c = beton; for (const [u, v, w, x, q] of places) if (m + o > u + v && m + o < w + x) c = q;
          if (fourche) { const C = [pt(i, a[0], 0), pt(i, b[0], 0), pt(s, a[1], 0), pt(s, b[1], 0)]; if (mere && C.every(q => dans(q, -1.55))) { a = b; continue; } if (dans([0, 1, 2].map(k => (C[0][k] + C[1][k] + C[2][k] + C[3][k]) / 4), 0)) c = dessus(i); }
          const N = plat ? [Ni, Ni, Ns, Ns] : [normale(i, a[0]), normale(i, b[0]), normale(s, a[1]), normale(s, b[1])]; facette(pt(i, a[0], 0), pt(i, b[0], 0), pt(s, a[1], 0), pt(s, b[1], 0), c, N);
          for (const q of plaques) if (Math.abs(m + o) < D(i) + D(s)) plaque(q, pt(i, a[0], 0), pt(i, b[0], 0), pt(s, a[1], 0), pt(s, b[1], 0), N);
          a = b;
        }
        for (const c of [-1, 1]) { if (fourche && dans(pt(i, c * B(i), 0), 0) && dans(pt(s, c * B(s), 0), 0)) continue; const cote = i => raide(i) ? [-p.dz[i] * p.ch[i] * c, -dev(i) * c, p.dx[i] * p.ch[i] * c] : [-p.dz[i] * c, 0, p.dx[i] * c], N = cote(i), M = cote(s); pan(c, pt(i, c * B(i), 0), pt(i, c * B(i), bas(i)), pt(s, c * B(s), 0), pt(s, c * B(s), bas(s)), garde[(c + 1) / 2] ? creme : flanc, N, M); } // les flancs
        for (const f of [0, 1]) if (garde[f]) { // la barrière, comme dans Trackmania : une bordure blanche épaisse, d'un seul tenant
          const c = f ? 1 : -1, L = (j, [d, y]) => pt(j, c * (D(j) + d), y), U = j => [-p.dz[j] * c, 0, p.dx[j] * c], nor = (j, u, v) => { const a = v[0] - u[0], b = v[1] - u[1], l = Math.hypot(a, b), V = U(j), N = normale(j, 0); return [0, 1, 2].map(k => V[k] * -b / l + N[k] * a / l); };
          for (let k = 1; k < PROFIL.length; k++) { const u = PROFIL[k - 1], v = PROFIL[k], m = nor(i, u, v), o = nor(s, u, v); pan(c, L(i, u), L(i, v), L(s, u), L(s, v), creme, m, o); }
          for (const [j, autre, w] of [[i, (i + n - 1) % n, -1], [s, s, 1]]) if (!p.gardes[f][autre] || p.ouvert && (w < 0 ? !i : s === n - 1)) { const N = [p.dx[j] * w, 0, p.dz[j] * w]; for (let k = 1; k < PROFIL.length; k++) { const u = PROFIL[k - 1], v = PROFIL[k]; pan(c * w, L(j, [v[0], 0]), L(j, v), L(j, [u[0], 0]), L(j, u), creme, N, N); } } // ses deux bouts
        }
        if (p.looping && (p.looping[i] || p.looping[s]) || p.h[i] + B(i) * Math.abs(dev(i)) - 1.6 > sol) { const N = normale(i, 0).map(q => -q); facette(pt(i, B(i), bas(i)), pt(i, -B(i), bas(i)), pt(s, B(s), bas(s)), pt(s, -B(s), bas(s)), flanc, [N, N, N, N]); } // le dessous
        for (const [j, autre, c] of [[i, (i + n - 1) % n, -1], [s, (s + 1) % n, 1]]) if (p.trou[autre]) { const N = [p.dx[j] * c, 0, p.dz[j] * c]; for (let k = 0, m = p.bosse && p.bosse[j] ? 12 : 1; k < m; k++) { const u = (2 * k / m - 1) * B(j), v = (2 * (k + 1) / m - 1) * B(j), q = e => (p.bosse ? S.bombe(p.bosse[j], p.demi[j], B(j)) - S.bombe(p.bosse[j], p.demi[j], e) : 0) + bas(j); facette(pt(j, u, 0), pt(j, u, q(u)), pt(j, v, 0), pt(j, v, q(v)), flanc, [N, N, N, N]); } } // le bout, au bord d'un saut
      }
      // Les murs posés : du béton, avec un bandeau bleu en haut. Même maillage et même matière que la route.
      const murs = p.murs.filter(q => !q.cache), bleu = coul(BLEU), ciel = [0, 1, 0], unite = a => { const l = Math.hypot(...a) || 1; return a.map(q => q / l); }, cotes = murs.map(q => q.S || unite([q.z - q.z2, 0, q.x2 - q.x])), coin = (a, b) => unite(a.map((q, k) => q + b[k]));
      murs.forEach((q, k) => { // N1, N2 : le haut du mur à ses deux bouts, d'équerre sur la route
        const N = cotes[k], n1 = q.N1 || ciel, n2 = q.N2 || ciel, suit = (a, b) => a && b && a.x2 === b.x && a.z2 === b.z, A = suit(murs[k - 1], q) ? coin(cotes[k - 1], N) : N, B = suit(q, murs[k + 1]) ? coin(N, cotes[k + 1]) : N, e = S.MUR.epais / 2, P = (b, c, y) => { const M = b ? B : A, n = b ? n2 : n1; return [(b ? q.x2 : q.x) + M[0] * e * c + n[0] * y, (b ? q.y2 : q.y) + M[1] * e * c + n[1] * y, (b ? q.z2 : q.z) + M[2] * e * c + n[2] * y]; }, H = q.haut, h = H - Math.min(0.5, H * 0.3);
        for (const c of [-1, 1]) { const n0 = A.map(q => q * c), n1 = B.map(q => q * c); for (const [u, v, q] of [[-0.4, h, beton], [h, H, bleu]]) facette(P(0, c, u), P(0, c, v), P(1, c, u), P(1, c, v), q, [n0, n0, n1, n1]); }
        facette(P(0, -1, H), P(0, 1, H), P(1, -1, H), P(1, 1, H), bleu, [n1, n1, n2, n2]);
        for (const [b, fin] of [[0, A === N], [1, B === N]]) if (fin) { const l = b ? 1 : -1, M = (q.D || [N[2], 0, -N[0]]).map(q => q * l); for (const [u, v, q] of [[-0.4, h, beton], [h, H, bleu]]) facette(P(b, -1, u), P(b, 1, u), P(b, -1, v), P(b, 1, v), q, [M, M, M, M]); }
      });
      for (let k = 1; k <= 12 && !nu && !p.manque.includes('depart'); k++) { // cases de départ
        const i = p.ouvert ? p.depart - k * 4 : (n * 4 + p.depart - k * 4) % n; if (i < 0 || p.trou[i]) break; const e = D(i) * (k & 1 ? -0.45 : 0.45), c = (u, w) => { const q = pt(i, e + u, 0.03); return [q[0] + p.dx[i] * w, q[1], q[2] + p.dz[i] * w]; };
        for (const [u1, w1, u2, w2] of [[-1.4, 0, 1.4, 0.25], [-1.4, -1.6, -1.2, 0], [1.2, -1.6, 1.4, 0]]) { const N = normale(i, 0); facette(c(u1, w1), c(u2, w1), c(u1, w2), c(u2, w2), blanc, [N, N, N, N]); }
      }
      clore(); for (const b of filles) this.route(b, G, 'cp');
      if (tp.length) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(tn, 3)); g.setAttribute('lieu', new THREE.Float32BufferAttribute(tl, 2)); g.setAttribute('demi', new THREE.Float32BufferAttribute(td, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3)); g.setAttribute('genre', new THREE.Float32BufferAttribute(tg, 1));
        const m = new THREE.Mesh(g, this.matTurbo); m.receiveShadow = true; G.add(m);
      }
      const pil = S.piliers(p, i0, Math.min(n, i1 + 1)).map(([x, z, y]) => [x, (sol + y) / 2, z, 0, 1, y - sol, 1]);
      this.semer(new THREE.CylinderGeometry(0.55, 0.7, 1, 10), '#c9d0d3', pil, null, G);
      const dresser = (geo, c, l, f) => { if (l.length) this.semer(geo, c, l.map(q => { const [y, h, r] = f(q), N = q.N || [0, 1, 0]; return [q.x + N[0] * y, q.y + N[1] * y, q.z + N[2] * y, 0, r, h, r, null, q.N]; }), null, G); }, tube = () => new THREE.CylinderGeometry(1, 1, 1, 20), bande = q => Math.min(0.6, q.haut * 0.3); // y : hauteur du milieu, h : hauteur, r : rayon
      dresser(tube(), '#d42a22', p.blocs, q => [0.85, 2.3, q.r]); dresser(tube(), '#ffffff', p.blocs, q => [1.1, 0.6, q.r * 1.02]);
      const ronds = t => p.ronds.filter(q => q.t === t);
      const poteaux = ronds('poteau'), bumpers = ronds('bumper'), quilles = ronds('quilles'), moyeux = ronds('tourniquet');
      dresser(tube(), BETON, poteaux, q => [(q.haut - bande(q) - 0.4) / 2, q.haut - bande(q) + 0.4, q.r]); dresser(tube(), BLEU, poteaux, q => [q.haut - bande(q) / 2, bande(q), q.r]);
      dresser(new THREE.CylinderGeometry(0.86, 1, 1, 24), JAUNE, bumpers, q => [0.4, 1.6, q.r]); dresser(tube(), '#ffffff', bumpers, q => [0.62, 0.4, q.r]);
      dresser(new THREE.CylinderGeometry(0.35, 1, 1, 16), '#f25500', quilles, q => [q.haut / 2 - 0.1, q.haut + 0.2, q.r]); dresser(new THREE.CylinderGeometry(0.62, 0.8, 1, 16), '#ffffff', quilles, q => [q.haut * 0.5, q.haut * 0.2, q.r * 1.02]);
      dresser(tube(), BETON, moyeux, q => [0.55, 1.9, q.r]);
      G.userData.mobiles = (p.mobiles || []).map(q => { // la longueur le long de z
        const g = new THREE.Group(), bloc = (c, y, h, e) => { const m = new THREE.Mesh(new THREE.BoxGeometry(e, h, q.l), new THREE.MeshLambertMaterial({ color: c })); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); };
        if (q.tour) { bloc(JAUNE, 0.65, 0.6, S.MUR.epais); bloc('#ffffff', 0.65, 0.2, S.MUR.epais * 1.04); } else { const b = Math.min(0.5, q.haut * 0.3); bloc(BETON, (q.haut - b - 0.3) / 2, q.haut - b + 0.3, S.MUR.epais); bloc(JAUNE, q.haut - b / 2, b, S.MUR.epais * 1.02); }
        if (q.N) g.up.set(...q.N); G.add(g); return { q: { ...q }, g };
      });
      this.bouger(0, G); this.tunnels(p, G); this.decors(p, G);
      { const la = t => nu ? nu === 'cp' && p.poses.includes(t) : !p.manque.includes(t); if (p.ouvert && la('depart')) this.arche(p, G, p.depart, 'DÉPART', '#0f7a35', false); if (la(p.ouvert || p.poses.includes('arrivee') ? 'arrivee' : 'depart')) this.arche(p, G, p.ligneA ?? p.arrivee, 'ARRIVÉE', '#d42a22', true); } if (!nu || nu === 'cp') p.controles.slice(1).forEach((i, k) => this.arche(p, G, i, 'CHECKPOINT ' + (k + 1), '#1769c2', false));
    }
    /* Les tunnels, tels que sim.js les a coupés : des blocs carrés, une travée tous les 4 m environ. La matière s'efface entre la caméra et la voiture suivie (voir vise). */
    tunnels(p, G) {
      const M = {}, t = Object.fromEntries(Object.entries({ noir: '#23292e', fond: '#14191d', vert: '#1c8a4e', vert2: '#146339', clair: BETON, gris: '#98a1a6', bleu: BLEU, blanc: '#f2f5f6', lampe: '#fff3cf', verre: '#a9dcf2', cyan: '#19e3ff', rose: '#ff2fb0', r0: '#7d7468', r1: '#8d8274', r2: '#6c6459', herbe: '#4c8a34', herbe2: '#57983c', bord: '#3f7a2c' }).map(([k, c]) => [k, coul(c)]));
      const L = (nom, a, b, d, f, c) => { const m = M[nom] ||= { pos: [], col: [] }; m.pos.push(...a, ...b, ...d, ...b, ...f, ...d); for (let k = 0; k < 6; k++) m.col.push(c.r, c.g, c.b); };
      const lieu = (s, e, y) => [s.x - s.dz * e * s.ch, s.y - e * s.dev + y, s.z + s.dx * e * s.ch], avance = (s, d) => ({ ...s, x: s.x + s.dx * d, z: s.z + s.dz * d });
      const entre = (s, v, f) => { const q = { ...s }; for (const k of ['x', 'y', 'z', 'dx', 'dz', 'dev', 'ch', 'B']) q[k] += (v[k] - s[k]) * f; return q; }; // la coupe à cette part du chemin de s à v
      // Un bloc droit entre les coupes s et v. g(coupe) : ses deux écarts au milieu de la route ; y0, y1 : ses hauteurs, des nombres ou des fonctions de la coupe ; bouts : ses deux faces en travers, inutiles quand un autre le prolonge.
      const bloc = (nom, s, v, g, y0, y1, c, bouts = true) => { const h = (y, q) => typeof y === 'function' ? y(q) : y, P = q => { const [a, b] = g(q), u = h(y0, q), w = h(y1, q); return [lieu(q, a, u), lieu(q, b, u), lieu(q, b, w), lieu(q, a, w)]; }, A = P(s), B = P(v); for (let k = 0; k < 4; k++) L(nom, A[k], A[(k + 1) % 4], B[k], B[(k + 1) % 4], c); if (bouts) for (const Q of [A, B]) L(nom, Q[0], Q[1], Q[3], Q[2], c); };
      const cote = (c, a, b) => s => [c * (s.B + a), c * (s.B + b)], tout = a => s => [-s.B - a, s.B + a], e = S.MUR.epais / 2, bas = -S.DALLE, deux = f => { f(-1); f(1); }; // cote : compté depuis le milieu du mur, vers le dehors
      const pan = (nom, s, v, c, x, y0, y1, q) => L(nom, lieu(s, c * (s.B + x), y0), lieu(s, c * (s.B + x), y1), lieu(v, c * (v.B + x), y0), lieu(v, c * (v.B + x), y1), q), plafond = (nom, s, v, y, q, x = 0) => L(nom, lieu(s, -s.B - x, y), lieu(s, s.B + x, y), lieu(v, -v.B - x, y), lieu(v, v.B + x, y), q);
      const portique = (s, v, H, x0, x1, y0, y1, q, nom = 'dur', pied = bas) => { deux(c => bloc(nom, s, v, cote(c, x0, x1), pied, H + y1, q)); bloc(nom, s, v, tout(x0), H + y0, H + y1, q); }; // deux poteaux et une poutre
      for (const T of p.tunnels) for (const l of T.suites) {
        const H = T.H, fin = l.length - 1, h = hasard(7 + T.k * 31), suit = j => { const q = l[j].voisin; return q && q.t === T.t && q.H === H; }; // suit : deux tunnels qui font tout le tour, sans portail entre eux
        if (T.t === 'anneaux') { // un cadre noir, un néon dedans, et un gros cube à chaque angle
          const s = avance(l[0], -0.45), v = avance(l[0], 0.45), a = avance(l[0], -0.7), b = avance(l[0], 0.7), q = T.suites.indexOf(l) & 1 ? t.rose : t.cyan;
          portique(s, v, H, 0.15, 0.5, 0.15, 0.5, t.noir, 'dur', -0.4); portique(avance(s, -0.08), avance(v, 0.08), H, -0.15, 0.2, -0.15, 0.2, q, 'neon', -0.4);
          deux(c => { for (const [u, w, k] of [[-0.4, 1, t.blanc], [H - 1, H + 0.7, t.blanc]]) bloc('dur', a, b, cote(c, -0.25, 0.9), u, w, k); }); continue;
        }
        for (const j of [0, fin]) { const q = l[j].voisin; if (q && q.H < H) bloc('dur', l[j], avance(l[j], j ? -0.1 : 0.1), tout(0), q.H, H, t.noir); } // contre un tunnel plus bas, un mur ferme la marche entre les deux plafonds
        const portail = j => { if (suit(j)) return; const d = j ? -1 : 1, s = T.t === 'roche' && !l[j].voisin ? avance(l[j], -0.45 * d) : l[j], v = avance(l[j], 2 * d), f = avance(s, -0.12 * d); // un gros cadre carré : des cubes blancs aux angles, un liseré bleu et un néon en façade
          deux(c => { bloc('dur', s, v, cote(c, -e - 0.1, 1.5), bas, H - 1.1, t.noir); bloc('dur', f, avance(v, 0.12 * d), cote(c, -e - 0.2, 1.7), H - 1.1, H + 0.6, t.blanc); bloc('dur', f, s, cote(c, 0.9, 1.5), bas, H - 1.1, t.bleu); bloc('neon', f, s, cote(c, 0.1, 0.4), 0.4, H - 1.5, t.lampe); });
          const g = s => [-s.B + e + 0.2, s.B - e - 0.2]; bloc('dur', s, v, g, H - 0.6, H + 0.45, t.noir, true); bloc('dur', f, s, g, H + 0.05, H + 0.45, t.bleu); };
        const dedans = (s, v, j, a, b) => { deux(c => { pan('dedans', s, v, c, -e, 0, H, j & 1 ? a : b); bloc('dedans', s, v, cote(c, -e - 0.12, -e), 0, 0.7, t.noir, false); bloc('dedans', s, v, cote(c, -e - 0.12, -e), H - 0.7, H, t.noir, false); if (j && !(j & 1)) bloc('dedans', avance(s, -0.3), avance(s, 0.3), cote(c, -e - 0.3, -e), 0, H, t.noir); });
          plafond('dedans', s, v, H - 0.02, t.noir); if (j & 1) for (const x of [-0.5, 0.5]) bloc('neon', entre(s, v, 0.2), entre(s, v, 0.8), q => [q.B * x - 0.9, q.B * x + 0.9], H - 0.16, H - 0.03, t.lampe); }; // des panneaux, des nervures et des lampes carrées au plafond
        if (T.t === 'verre') { // une cage carrée : des barres noires tous les 4 m, du verre entre elles
          const m = Math.max(3, H * 0.5), haut = H + S.TOIT;
          for (let j = 0; j < fin; j++) { const s = l[j], v = l[j + 1];
            deux(c => { bloc('dur', s, v, cote(c, -e, e), bas, 0.9, t.noir, false); bloc('dur', s, v, cote(c, -e - 0.04, e + 0.04), 0.9, 1.15, t.blanc, false); pan('verre', s, v, c, 0, 1.15, H, t.verre); bloc('dur', s, v, cote(c, -0.12, 0.12), m - 0.12, m + 0.12, t.noir, false); bloc('dur', s, v, cote(c, -e, e + 0.05), H - 0.15, haut, t.noir, false); });
            plafond('verre', s, v, haut - 0.1, t.verre); for (const x of [-1 / 3, 1 / 3]) bloc('dur', s, v, q => [q.B * x - 0.12, q.B * x + 0.12], haut - 0.24, haut, t.noir, false); }
          for (let j = 1; j < fin; j++) portique(avance(l[j], -0.17), avance(l[j], 0.17), H, -0.17, 0.3, -0.02, S.TOIT + 0.04, t.noir);
        } else if (T.t === 'tunnel') { // des travées de 8 m entre de grosses nervures noires : deux de panneaux verts, puis une en treillis, comme les tours
          const haut = H + S.TOIT;
          for (let j = 0; j < fin; j++) { const s = l[j], v = l[j + 1], m = entre(s, v, 0.5), treillis = (j >> 1) % 3 === 2; dedans(s, v, j, t.clair, t.gris);
            plafond('dur', s, v, haut, j & 2 ? t.fond : t.noir, e);
            deux(c => { bloc('dur', s, v, cote(c, 0, 0.55), bas, 0.8, t.noir, false); bloc('dur', s, v, cote(c, 0, 0.55), H - 0.9, haut + 0.01, t.noir, false);
              if (!treillis) { pan('dur', s, m, c, e, 0.8, H - 0.9, t.vert); pan('dur', m, v, c, e, 0.8, H - 0.9, t.vert2); }
              else { pan('dur', s, v, c, e, 0.8, H - 0.9, t.fond); const y = [0.8, H - 0.9], w = Math.min(0.5, H * 0.06), X = (y0, y1, x) => L('dur', lieu(s, c * (s.B + x), y0 - w), lieu(s, c * (s.B + x), y0 + w), lieu(v, c * (v.B + x), y1 - w), lieu(v, c * (v.B + x), y1 + w), t.gris); X(...y, 0.4); X(y[1], y[0], 0.43); } }); }
          for (let j = 2; j < fin; j += 2) { const s = avance(l[j], -0.45), v = avance(l[j], 0.45); deux(c => bloc('dur', s, v, cote(c, 0, 0.85), bas, haut + 0.08, t.noir)); bloc('dur', s, v, tout(0), haut - 0.1, haut + 0.08, t.noir); }
        } else { // un gros bloc de terrain : des cubes de roche plus ou moins sortis, et de l'herbe dessus qui déborde
          const haut = H + S.BUTTE, N = Math.max(3, Math.round((haut - l.pied.reduce((a, y) => a + y, 0) / l.length) / 3.4)), O = l.map((s, j) => ({ ...s, pied: l.pied[j] - 0.3 })), y = k => q => q.pied + (haut - 0.9 - q.pied) * k / N, dehors = (c, a, b) => s => [c * (s.B + s.roc[(c + 1) / 2] + a), c * (s.B + s.roc[(c + 1) / 2] + b)], pierre = () => t['r' + (h() * 3 | 0)], C = Math.max(2, Math.round(l[0].B / 2)); // C : cases d'herbe en travers
          for (let j = 0; j < fin; j++) { const s = O[j], v = O[j + 1]; dedans(s, v, j, t.r0, t.r1);
            deux(c => { for (let k = 0; k < N; k++) bloc('dur', s, v, dehors(c, -0.6, (h() * 3 | 0) * 0.2), y(k), y(k + 1), pierre()); bloc('dur', s, v, dehors(c, -0.6, 0.55), haut - 0.9, haut - 0.03, t.bord); const m = entre(s, v, 0.5); bloc('dur', j & 1 ? s : m, j & 1 ? m : v, dehors(c, -0.6, 0.5), haut - 1.5 - h() * 0.7, haut - 0.9, t.bord); });
            for (let k = 0; k < C; k++) { const X = (q, k) => { const a = q.B + q.roc[0] + 0.55, b = q.B + q.roc[1] + 0.55; return -a + (a + b) * k / C; }; L('dur', lieu(s, X(s, k), haut), lieu(s, X(s, k + 1), haut), lieu(v, X(v, k), haut), lieu(v, X(v, k + 1), haut), (k + (j >> 1)) & 1 ? t.herbe : t.herbe2); } }
          for (const j of [0, fin]) { if (suit(j)) continue; const s = O[j], d = j ? -1 : 1, n = Math.round(s.B / 2), z = () => avance(s, -(h() * 3 | 0) * 0.15 * d), f = avance(s, 0.6 * d); // la façade, en cubes elle aussi
            deux(c => { for (let k = 0; k < N; k++) bloc('dur', z(), f, q => [c * (q.B + e), c * (q.B + q.roc[(c + 1) / 2])], y(k), y(k + 1), pierre()); }); for (let k = 0; k < n; k++) bloc('dur', z(), f, q => [-q.B - e + (q.B + e) * 2 * k / n, -q.B - e + (q.B + e) * 2 * (k + 1) / n], H, haut - 0.9, pierre());
            bloc('dur', avance(s, -0.5 * d), f, q => [-q.B - q.roc[0] - 0.55, q.B + q.roc[1] + 0.55], haut - 0.9, haut - 0.03, t.bord); }
        }
        for (const j of [0, fin]) portail(j);
      }
      for (const nom in M) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M[nom].pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(M[nom].col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.matTunnel(nom)); m.castShadow = nom !== 'verre' && nom !== 'neon'; m.receiveShadow = nom !== 'neon'; G.add(m); }
    }
    matTunnel(nom) {
      const l = this._tunnel ||= {}; if (l[nom]) return l[nom]; const o = { vertexColors: true, side: THREE.DoubleSide };
      const m = nom === 'neon' ? new THREE.MeshBasicMaterial({ ...o, toneMapped: false }) : nom === 'verre' ? new THREE.MeshStandardMaterial({ ...o, transparent: true, opacity: 0.24, depthWrite: false, roughness: 0.08, envMapIntensity: 1.1 }) : new THREE.MeshStandardMaterial({ ...o, roughness: 0.85, envMapIntensity: nom === 'dedans' ? 0.55 : 0.35 });
      // vise : xyz, ce que la caméra suit ; w, le rayon de la trouée en mètres (0 : aucune ; négatif : les tunnels disparaissent, pour peindre la route)
      return l[nom] = grain(m, 'tunnel-' + nom, 'if(vise.w<0.)discard;' + TROUEE + (nom === 'neon' || nom === 'verre' ? '' : 'diffuseColor.rgb*=.9+.16*bruit(vMonde.xz*.5+vMonde.y*.7);'), { vise: this.vise });
    }
    /* Les blocs cubiques. Chaque forme (sorte, taille, couleur) n'est construite qu'une fois, puis copiée partout où elle sert. */
    cubes(p, G) {
      const de = new Map(), lacs = new Map();
      for (const q of p.cubes) { const k = q.t === 'bassin' ? 'lac' + q.y : [q.t, q.l, q.p, q.h, q.c, q.y > 0].join(), m = q.t === 'bassin' ? lacs : de; if (m.has(k)) m.get(k).l.push(q); else m.set(k, { l: [q] }); }
      for (const { l } of lacs.values()) de.set('lac' + l.map(q => [q.x, q.z, q.l, q.p, q.c, q.y > 0]).join(), { l: [{ ...l[0], x: 0, z: 0 }], lac: this.contour(l) }); // les bassins d'un même niveau ne font qu'un plan d'eau
      const memo = this._cubes ||= new Map(); if (memo.size > 300) memo.clear();
      for (const [k, { l, lac }] of de) { if (!memo.has(k)) memo.set(k, this.formeCube(l[0], lac)); for (const [f, mat] of [[memo.get(k).dur, this.matCube(false)], [memo.get(k).eau, this.matCube(true)]]) if (f) { const g = new THREE.BufferGeometry(); for (const a in f) g.setAttribute(a, new THREE.BufferAttribute(f[a], 3)); this.semer(g, null, l.map(q => [q.x, q.bas, q.z, 0, 1, 1, 1]), mat, G); const m = G.children[G.children.length - 1]; m.castShadow = f === memo.get(k).dur; m.receiveShadow = true; } }
      if (G.userData.cubes) { const b = G.userData.boite = new THREE.Box3(); for (const q of p.cubes) { b.expandByPoint(new V3(q.x, q.bas, q.z)); b.expandByPoint(new V3(q.x2, q.haut + (S.CUBES[q.t].arbres ? 4 : 0), q.z2)); } }
    }
    matCube(eau) { const k = eau ? '_eau' : '_cube'; return this[k] ||= eau ? grain(new THREE.MeshLambertMaterial({ vertexColors: true }), 'eau', 'diffuseColor.rgb*=.86+.2*bruit(q*.12)+.12*bruit(q*.9+3.);') : grain(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.4 }), 'cube', TROUEE + 'diffuseColor.rgb*=.9+.14*bruit(vMonde.xz*.4+vMonde.y*.5);', { vise: this.vise }); }
    contour(l) { // des bassins qui se touchent ou se chevauchent : les cases de leur réunion, { x0, x1, z0, z1, c (couleur), vide(i, j) : pas d'eau dans la case d'à côté }
      const axe = (a, b) => [...new Set(l.flatMap(q => [q[a], q[a] + q[b]]))].sort((u, v) => u - v), X = axe('x', 'l'), Z = axe('z', 'p'), eau = new Map(), N = Z.length;
      for (const q of l) for (let i = X.indexOf(q.x); X[i] < q.x + q.l; i++) for (let j = Z.indexOf(q.z); Z[j] < q.z + q.p; j++) eau.set(i * N + j, q.c);
      return [...eau].map(([k, c]) => { const j = k % N, i = (k - j) / N; return { x0: X[i], x1: X[i + 1], z0: Z[j], z1: Z[j + 1], c, vide: (a, b) => !eau.has((i + a) * N + j + b) }; }); // X et Z finissent par un bord sans case : pas de confusion d'une rangée à l'autre
    }
    formeCube({ t, l, p, h, c, y }, lac) { // la forme, son coin en (0, 0, 0) : { dur, eau }, des listes de facettes
      const listes = { dur: [[], [], []], eau: [[], [], []] }, teinte = COUL_CUBES[c], noir = '#23292e', herbe = '#4c8a34', fond = '#14191d';
      const face = (a, b, d, f, n, q, dans = 'dur') => { const [P, N, C] = listes[dans], k = coul(q), r = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], bon = (r[1] * s[2] - r[2] * s[1]) * n[0] + (r[2] * s[0] - r[0] * s[2]) * n[1] + (r[0] * s[1] - r[1] * s[0]) * n[2] > 0; for (const v of bon ? [a, b, d, b, f, d] : [a, d, b, b, d, f]) { P.push(...v); N.push(...n); C.push(k.r, k.g, k.b); } }; // a, b, d, f : les coins, en N ; n : la normale
      const pave = (x0, y0, z0, x1, y1, z1, q) => { for (const [n, s] of [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]]) { const m = [x0, y0, z0], M = [x1, y1, z1], u = (n + 1) % 3, w = (n + 2) % 3, v = (i, j) => { const r = [0, 0, 0]; r[n] = s ? M[n] : m[n]; r[u] = i ? M[u] : m[u]; r[w] = j ? M[w] : m[w]; return r; }, N = [0, 0, 0]; N[n] = s ? 1 : -1; face(v(0, 0), v(1, 0), v(0, 1), v(1, 1), N, q); } };
      // Les quatre côtés : lieu(u, y, d) donne le point à u m du coin, à la hauteur y, d m en retrait.
      const cotes = [[l, (u, y, d) => [u, y, d], [0, 0, -1]], [l, (u, y, d) => [u, y, p - d], [0, 0, 1]], [p, (u, y, d) => [d, y, u], [-1, 0, 0]], [p, (u, y, d) => [l - d, y, u], [1, 0, 0]]];
      const pan = ([, L, n], u0, u1, y0, y1, d, q) => face(L(u0, y0, d), L(u1, y0, d), L(u0, y1, d), L(u1, y1, d), n, q);
      const poutre = (C, u0, y0, u1, y1, e, d0, d1, q) => { const [, L, n] = C, a = u1 - u0, b = y1 - y0, k = Math.hypot(a, b) || 1, x = -b / k * e / 2, z = a / k * e / 2, N = ([i, j]) => { const o = L(0, 0, 0), v = L(i, j, 0); return [v[0] - o[0], v[1] - o[1], v[2] - o[2]]; }; face(L(u0 + x, y0 + z, d0), L(u1 + x, y1 + z, d0), L(u0 - x, y0 - z, d0), L(u1 - x, y1 - z, d0), n, q); for (const s of [1, -1]) face(L(u0 + x * s, y0 + z * s, d0), L(u1 + x * s, y1 + z * s, d0), L(u0 + x * s, y0 + z * s, d1), L(u1 + x * s, y1 + z * s, d1), N([x * s / e * 2, z * s / e * 2]), q); };
      const bas = y > 0 ? 0 : -0.3, haut = h - 0.15, cases = L => Math.max(1, Math.round(L / 8)); // haut : le même dessus que dans sim.js. Deux couleurs ne se recouvrent jamais au même niveau, sinon elles scintillent
      const treillis = (C, y0, y1, plein) => { const w = C[0], N = cases(w), e = Math.min(0.6, (y1 - y0) * 0.14); if (plein) pan(C, 0, w, y0, y1, 0.7, fond); for (let k = 0; k < N; k++) { const a = w * k / N, b = w * (k + 1) / N; poutre(C, a, y0, b, y1, e, 0.1, 0.5, noir); poutre(C, a, y1, b, y0, e, 0.12, 0.5, noir); if (k) poutre(C, a, y0, a, y1, e, 0.06, 0.5, noir); } };
      const panneau = (C, y0, y1, q) => { const w = C[0], N = Math.max(1, Math.round(w / 2)), a = coul(q), sombre = '#' + a.clone().multiplyScalar(0.72).convertLinearToSRGB().getHexString(); for (let k = 0; k < N; k++) pan(C, w * k / N, w * (k + 1) / N, y0, y1, 0.3, k & 1 ? q : sombre); };
      const coins = (e, y0, y1, q) => { for (const x of [0, l - e]) for (const z of [0, p - e]) pave(x, y0, z, x + e, y1, z + e, q); }, ceinture = (C, y, e, q) => poutre(C, 0, y, C[0], y, e, 0, 0.8, q), dessus = (q, d = 0) => face([d, haut, d], [l - d, haut, d], [d, haut, p - d], [l - d, haut, p - d], [0, 1, 0], q), dessous = q => { if (y > 0) face([0, 0, 0], [l, 0, 0], [0, 0, p], [l, 0, p], [0, -1, 0], q); };
      if (t === 'bassin') {
        const H = 0.3, e = 0.7, eau = S.CUBES.bassin.bas; for (const { x0, x1, z0, z1, c, vide } of lac) { // le rebord ne suit que le tour du plan d'eau
          face([x0, eau, z0], [x1, eau, z0], [x0, eau, z1], [x1, eau, z1], [0, 1, 0], '#0a86b4', 'eau'); const bord = (a, b, d, f) => pave(a, bas, b, d, H, f, COUL_CUBES[c]);
          if (vide(-1, 0)) bord(x0, z0, x0 + e, z1); if (vide(1, 0)) bord(x1 - e, z0, x1, z1); if (vide(0, -1)) bord(x0, z0, x1, z0 + e); if (vide(0, 1)) bord(x0, z1 - e, x1, z1);
          for (const a of [-1, 1]) for (const b of [-1, 1]) if (vide(a, b) && !vide(a, 0) && !vide(0, b)) { const x = a < 0 ? x0 : x1 - e, z = b < 0 ? z0 : z1 - e; bord(x, z, x + e, z + e); } // un coin rentrant
        }
      } else if (t === 'tour') { // un étage sur trois est un treillis noir, le bas toujours
        const N = Math.max(1, Math.round(h / 8)), e = Math.min(1.4, h * 0.3); coins(1.1, bas, haut - 0.1, noir); dessus(herbe, 0.8); dessous(noir); cotes.forEach(C => { for (let k = 0; k < N; k++) { const a = k ? haut * k / N : bas, b = haut * (k + 1) / N; if (N > 1 && k % 3 === 0) treillis(C, a, b, true); else panneau(C, a, b, teinte); if (k && (k % 3 < 2)) ceinture(C, a, 0.7, noir); } ceinture(C, haut - e / 2, e, noir); });
      } else if (t === 'treillis') {
        const N = Math.max(1, Math.round(h / 8)); coins(0.7, bas, haut, teinte); dessus(teinte); dessous(teinte); cotes.forEach(C => { for (let k = 0; k < N; k++) { treillis(C, k ? haut * k / N : 0, haut * (k + 1) / N); ceinture(C, haut * k / N + 0.3, 0.6, teinte); } ceinture(C, haut - 0.3, 0.6, teinte); });
      } else if (t === 'dalle') {
        coins(0.9, bas, haut, teinte); dessus(teinte); dessous(teinte); cotes.forEach(C => { if (h >= 3) treillis(C, bas, haut, true); else pan(C, 0, C[0], bas, haut, 0, teinte); ceinture(C, haut - 0.4, 0.8, teinte); if (h >= 3) ceinture(C, 0.3, 0.6, teinte); });
      } else if (t === 'cube') {
        pave(0.25, bas + 0.1, 0.25, l - 0.25, haut - 0.1, p - 0.25, teinte); coins(0.8, bas, haut, '#ffffff'); dessus(teinte, 0.8); cotes.forEach(C => { ceinture(C, haut - 0.4, 0.8, '#ffffff'); ceinture(C, 0.4, 0.8, '#ffffff'); });
      } else { // plateau et plateau avec mare
        const e = Math.min(0.9, h * 0.4); dessus(herbe, 0.8); dessous(noir); cotes.forEach(C => { panneau(C, bas, haut, teinte); ceinture(C, haut - e / 2, e, '#3f7a2c'); });
        if (S.CUBES[t].rond) { const R = S.CUBES[t].rond * Math.min(l, p), x = l / 2, z = p / 2, P = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; for (let k = 0; k < 36; k++) { const a = k / 18 * Math.PI, b = (k + 1) / 18 * Math.PI; face(P(a, 0, h), P(b, R, h), P(a, R, h), P(a, R, h), [0, 1, 0], '#0a86b4', 'eau'); face(P(a, R, h + 0.1), P(b, R, h + 0.1), P(a, R + 1, h + 0.1), P(b, R + 1, h + 0.1), [0, 1, 0], '#e9edee'); for (const [r, s] of [[R, -1], [R + 1, 1]]) face(P(a, r, haut), P(b, r, haut), P(a, r, h + 0.1), P(b, r, h + 0.1), [Math.cos(a) * s, 0, Math.sin(a) * s], '#e9edee'); } }
      }
      return Object.fromEntries(Object.entries(listes).map(([k, [P, N, C]]) => [k, P.length ? { position: new Float32Array(P), normal: new Float32Array(N), color: new Float32Array(C) } : null]));
    }
    /* Les décors : chaque sorte est une seule forme, copiée partout où il en faut. Au repos elle mesure 1 m de haut (ou de large pour un rocher). */
    decors(p, G) {
      if (p.decors.length) { const b = G.userData.boite = new THREE.Box3(); for (const q of p.decors) { const r = q.t === 'rocher' ? q.l / 2 : q.l ? Math.max(q.l, S.TRIBUNE.fond) / 2 * 0.8 : q.h * 0.25, h = q.t === 'rocher' ? q.l / 2 : q.h; b.expandByPoint(new V3(q.x - r, q.y, q.z - r)); b.expandByPoint(new V3(q.x + r, q.y + h, q.z + r)); } } // pour cadrer sa tuile : three.js ne sait pas mesurer des copies
      const de = {}; p.decors.forEach((q, i) => { const h = hasard(1 + Math.abs(Math.round(q.x * 31 + q.z * 17)) % 99991); h(); (de[q.t] ||= []).push({ ...q, tour: h() * 6.28, r: h() }); });
      const cyl = (a, b, h, n, x = 0, y = 0, z = 0) => { const g = new THREE.CylinderGeometry(a, b, h, n); g.translate(x, y + h / 2, z); return g; }, boule = (r, x, y, z, k = 1) => { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, k, 1); g.translate(x, y, z); return g; };
      const semer = (l, geo, f, c, mat) => this.semer(geo, '#ffffff', l.map(q => { const [x, y, z] = f ? f(q) : [q.h, q.h, q.h]; return [q.x, q.y - 0.1, q.z, q.fixe ? q.a : q.tour, x, y, z, typeof c === 'function' ? c(q) : c]; }), mat, G), parmi = (...l) => q => l[q.r * l.length | 0];
      const plat = () => this._decor ||= new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.95, envMapIntensity: 0.5 }), ombre = () => { G.children[G.children.length - 1].castShadow = true; };
      const pousse = (l, tronc, c1, feuilles, c2) => { semer(l, tronc, null, c1, plat()); ombre(); semer(l, feuilles, null, c2, plat()); ombre(); };
      if (de.arbre) pousse(de.arbre, cyl(0.025, 0.04, 0.5, 7), '#6b4a30', fusion([boule(0.24, 0, 0.62, 0, 0.9), boule(0.17, 0.16, 0.5, 0.06), boule(0.17, -0.13, 0.52, 0.1), boule(0.16, 0, 0.48, -0.16), boule(0.16, 0.03, 0.84, 0.02)]), parmi('#4f8f34', '#5fa03a', '#3f7d33', '#7aa83a'));
      if (de.sapin) pousse(de.sapin, cyl(0.02, 0.03, 0.25, 7), '#5b4030', fusion([[0.24, 0.4, 0.15], [0.19, 0.36, 0.38], [0.13, 0.36, 0.64]].map(([r, h, y]) => cyl(0, r, h, 8, 0, y))), parmi('#2f6b3a', '#37784a', '#28603a'));
      if (de.palmier) { const palme = k => { const a = k * Math.PI / 4.5, g = new THREE.PlaneGeometry(0.2, 0.5, 2, 5), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const x = v.getX(i), d = v.getY(i) + 0.25, f = d / 0.5, w = x * Math.sin(Math.PI * Math.min(1, f * 0.9 + 0.1)) ; v.setXYZ(i, w, 0.93 + 0.1 * Math.sin(f * 2.2) - 0.2 * f * f - Math.abs(w) * 0.5, d); } g.rotateY(a); g.computeVertexNormals(); return g; };
        pousse(de.palmier, fusion(Array.from({ length: 7 }, (_, k) => cyl(0.021 - k * 0.0008, 0.029 - k * 0.0008, 0.14, 7, 0.006 * Math.sin(k), k * 0.133))), '#8a6a48', fusion([...Array.from({ length: 9 }, (_, k) => palme(k)), boule(0.03, 0, 0.92, 0)]), parmi('#4c9a3c', '#5cab40', '#3f8a3a')); }
      if (de.cactus) { const bras = (s, y, h) => [cyl(0.055, 0.055, 0.2, 9).rotateZ(Math.PI / 2 * -s).translate(s * 0.06, y, 0), cyl(0.05, 0.055, h, 9, s * 0.25, y - 0.05), boule(0.05, s * 0.25, y - 0.05 + h, 0)]; semer(de.cactus, fusion([cyl(0.09, 0.1, 0.92, 11), boule(0.09, 0, 0.92, 0), ...bras(1, 0.36, 0.32), ...bras(-1, 0.52, 0.28)]), null, parmi('#3c8f4c', '#469a52'), plat()); ombre(); }
      if (de.rocher) { const g = new THREE.IcosahedronGeometry(0.5, 1), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i), k = 0.94 + 0.16 * Math.sin(x * 9 + 1) * Math.sin(y * 11 + z * 8); v.setXYZ(i, x * k, Math.max(-0.1, y * k) * 0.95 + 0.05, z * k); } g.computeVertexNormals(); semer(de.rocher, g, q => [q.l, q.l, q.l], parmi('#8d8678', '#9a9385', '#7d7a72'), plat()); ombre(); }
      if (de.drapeau) { semer(de.drapeau, fusion([cyl(0.008, 0.012, 1, 8), boule(0.016, 0, 1, 0)]), null, '#e4e8ea', plat()); ombre(); const g = new THREE.PlaneGeometry(0.34, 0.2, 10, 1), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const x = v.getX(i) + 0.17; v.setXYZ(i, x, v.getY(i) + 0.88 - x * 0.05, Math.sin(x * 20) * 0.1 * x); } g.computeVertexNormals(); semer(de.drapeau, g, null, parmi('#d42a22', '#1769c2', '#ffc81e', '#0f7a35'), this._toile ||= new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide })); ombre(); }
      for (const q of ['projecteur', 'ecran', 'tribune', 'fleche'].flatMap(t => de[t] || [])) q.fixe = true;
      if (de.projecteur) { const l = de.projecteur, u = q => [q.h / 18, q.h / 18, q.h / 18], spots = [-1.5, -0.5, 0.5, 1.5].flatMap(x => [0, 1].map(y => boite(0.8, 0.8, 0.15, x, 17 + y, 0.45)));
        for (const q of l) { let m = 0, d = Infinity; for (let i = 0; i < p.n; i++) { const c = (p.x[i] - q.x) ** 2 + (p.z[i] - q.z) ** 2; if (c < d) { d = c; m = i; } } q.a = d > 1 ? Math.atan2(p.x[m] - q.x, p.z[m] - q.z) : 0; } // il éclaire la route la plus proche
        semer(l, fusion([cyl(0.22, 0.36, 16.5, 10), boite(4.4, 2.3, 0.5, 0, 17.5, 0.1)]), u, '#8d989e', plat()); ombre(); semer(l, fusion(spots), u, null, this._spot ||= new THREE.MeshBasicMaterial({ color: '#fff6da', toneMapped: false })); }
      if (de.ecran) { semer(de.ecran, fusion([boite(1, 1, 1, 0, 0.5, 0)]), q => [q.l + 0.8, q.h + 0.1, 0.5], '#222b31', plat()); ombre(); const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0.5); semer(de.ecran.map(q => ({ ...q, y: q.y + 0.1 + q.h * 0.14 })), g, q => [q.l, q.h * 0.82, 0.54], null, this._dalle ||= new THREE.MeshBasicMaterial({ map: this.ecranGeant(), toneMapped: false })); }
      if (de.tribune) { const { fond, haut, devant } = S.TRIBUNE, N = 6, marches = [], gens = [], HABITS = ['#d42a22', '#ffc81e', '#1f6fd0', '#ffffff', '#f08a24', '#22303a', '#4fa03c']; for (let k = 0; k < N; k++) { const h = devant + (haut - 1 - devant) * k / (N - 1), d = fond / N; marches.push(boite(1, h, d, 0, h / 2, fond / 2 - d * (k + 0.5))); }
        semer(de.tribune, fusion([...marches, boite(1, haut, 0.3, 0, haut / 2, -fond / 2 + 0.15)]), q => [q.l, 1, 1], '#aeb6ba', plat()); ombre();
        for (const q of de.tribune) { const h = hasard(5 + q.k), C = Math.cos(q.a), I = Math.sin(q.a), nb = Math.floor(q.l / 1.1); for (let k = 0; k < N; k++) for (let j = 0; j < nb; j++) { if (h() < 0.2) continue; const u = (j + 0.5 - nb / 2) * 1.1, v = fond / 2 - fond / N * (k + 0.6), y = devant + (haut - 1 - devant) * k / (N - 1); gens.push({ x: q.x + C * u + I * v, y: q.y + y + 0.1, z: q.z - I * u + C * v, fixe: true, a: q.a, habit: HABITS[h() * 7 | 0], g: 0.9 + h() * 0.25 }); } }
        semer(gens, boite(0.5, 0.75, 0.35, 0, 0.375, 0), q => [1, q.g, 1], q => q.habit, plat()); semer(gens, boite(0.26, 0.28, 0.26, 0, 0.92, 0), q => [1, q.g, 1], '#d9a98c', plat()); }
      if (de.fleche) for (const sens of [-1, 1]) { const l = de.fleche.filter(q => q.sens === sens); if (!l.length) continue; semer(l, boite(1, 1, 1, 0, 0.5, 0), q => [q.l + 0.3, q.h + 0.1, 0.4], '#22303a', plat()); ombre(); const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0.5); semer(l.map(q => ({ ...q, y: q.y + 0.1 + q.h * 0.25 })), g, q => [q.l, q.h * 0.72, 0.44], null, (this._fleche ||= {})[sens] ||= this.matFleche(sens)); }
    }
    matFleche(sens) { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 512; c.height = 192; x.fillStyle = '#d42a22'; x.fillRect(0, 0, 512, 192); if (sens < 0) { x.translate(512, 0); x.scale(-1, 1); } x.fillStyle = '#fff'; for (const a of [40, 200, 360]) { x.beginPath(); for (const [u, v] of [[0, 20], [50, 20], [112, 96], [50, 172], [0, 172], [62, 96]]) x.lineTo(a + u, v); x.fill(); } return new THREE.MeshBasicMaterial({ map: image(c), toneMapped: false }); }
    ecranGeant() { if (!this.tEcran) { const c = this.cEcran = document.createElement('canvas'); c.width = 1024; c.height = 448; this.tEcran = image(c); this.tableau(...(this.lignesEcran || ['IA CIRCUIT', ''])); } return this.tEcran; }
    bouger(t, G = this.groupePiste) { // les obstacles mobiles, à l'instant t de la course
      if (G === this.groupePiste) for (const L of this.groupeLibres.children) this.bouger(t, L);
      for (const { q, g } of G.userData.mobiles || []) { S.placerMobile(q, t); g.position.set((q.x + q.x2) / 2, (q.y + q.y2) / 2, (q.z + q.z2) / 2); g.lookAt(q.x2, q.y2, q.z2); }
    }
    get matTurbo() { // les plaques : de la peinture sur la route, même matière et même grain qu'elle. Fond de couleur, cadre blanc, et des flèches ou un symbole selon vGenre
      if (this._turbo) return this._turbo; const m = grain(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, envMapIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), 'turbo', `
        vec2 a=abs(vLieu),b=a-vDemi+.5;float r=length(max(b,0.))+min(max(b.x,b.y),0.)-.5,f=min(.3,.6*(fwidth(vLieu.x)+fwidth(vLieu.y)));if(r>0.)discard;
        float cadre=smoothstep(-.22-f,-.22+f,r),x=vDemi.x-a.x,g=vGenre+.5,motif;
        if(g<2.){float P=g<1.?2.5:1.6,t=abs(fract((vLieu.y+a.x*min(1.,2.6/vDemi.x)+.55)/P)-.5)*P,e=g<1.?.42:.3;motif=(1.-smoothstep(e-f,e+f,t))*smoothstep(.75-f,.75+f,x)*smoothstep(.75-f,.75+f,vDemi.y-a.y);}
        else{ // un symbole tous les 6 m de large
          float n=max(1.,floor(vDemi.x/3.)),w=2.*vDemi.x/n,T=min(min(w*.5,vDemi.y)*.6,2.2);vec2 e=vec2(mod(vLieu.x+vDemi.x,w)-w*.5,vLieu.y)/T,m=abs(e);float an=abs(length(e)-.78)-.13,d;
          if(g<3.){float u=e.y+m.x*.9;d=max(min(abs(u-.75)-.17,min(abs(u-.2)-.17,abs(u+.35)-.17)),m.x-.8);} // réacteur : trois chevrons serrés
          else if(g<4.)d=min(max(an,e.y>0.?.3-m.x:-1.),max(m.x-.13,abs(e.y-.55)-.45)); // moteur coupé : le bouton d'arrêt
          else if(g<5.)d=min(an,max(min(abs(e.x-e.y),abs(e.x+e.y))*.707-.12,length(e)-.75)); // plus de freins : une croix
          else if(g<6.)d=min(an,max(min(m.y-.12,max(m.x-.12,e.y)),length(e)-.75)); // plus de direction : un volant
          else if(g<7.)d=max(abs(m.y-.36)-.16,m.x-.85); // vitesse bloquée : égal
          else if(g<8.)d=max(abs(m.x-.36)-.16,m.y-.85); // ralenti : pause
          else d=min(max(an,min(e.x,e.y)),max(abs(e.x-.78)+e.y*.8-.4,-e.y)); // remise à zéro : une flèche qui tourne
          float k=f/T;motif=1.-smoothstep(-k,k,d);}
        float blanc=max(motif,cadre);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),blanc);` + BITUME), avec = m.onBeforeCompile;
      m.onBeforeCompile = s => { avec(s); s.vertexShader = 'attribute vec2 lieu,demi;attribute float genre;varying vec2 vLieu,vDemi;varying float vGenre;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLieu=lieu;vDemi=demi;vGenre=genre;'); s.fragmentShader = 'varying vec2 vLieu,vDemi;varying float vGenre;\n' + s.fragmentShader; };
      return this._turbo = m;
    }
    rangerStade(force) { if (!force && !this.stadeVieux) return; this.stadeVieux = false; this.vider(this.groupeStade); this.bStade = { b: this.bornes(this.p), y: this.ySol }; this.groupeStade.position.y = 0; const b = this.bornes(this.p); this.centre.set((b[0] + b[2]) / 2, 0, (b[1] + b[3]) / 2); this.stade(b); }
    // Beaucoup de copies d'une même forme. liste : [x, y, z, angle, sx, sy, sz, couleur]
    semer(geo, couleur, liste, mat, G = this.groupePiste) {
      const M = new THREE.InstancedMesh(geo, mat || new THREE.MeshLambertMaterial({ color: couleur }), Math.max(1, liste.length)), q = new THREE.Quaternion(), haut = new V3(0, 1, 0); // o : place, angle, tailles, couleur, et le dessus de la route si l'objet penche avec elle
      liste.forEach((o, k) => { M.setMatrixAt(k, this.m.compose(new V3(o[0], o[1], o[2]), o[8] ? q.setFromUnitVectors(haut, new V3(...o[8])) : q.setFromAxisAngle(haut, o[3]), new V3(o[4], o[5], o[6]))); if (o[7]) M.setColorAt(k, coul(o[7])); });
      M.count = liste.length; M.castShadow = !mat; M.frustumCulled = false; G.add(M);
    }

    /* ---------- Le stade : une arène fermée, sombre et vitrée, enveloppée de lames blanches qui partent du sol, tournent en spirale et passent par-dessus les tribunes jusqu'à un anneau de lumière ---------- */
    montrerStade(oui) { this.sansStade = !oui; if (this.tribunes) { this.tribunes.visible = oui; this.ombreToit.w = oui ? 1 : 0; } } // sans : l'herbe seule, à perte de vue
    stade(b) {
      const P = this.groupeStade, G = this.tribunes = new THREE.Group(), y0 = this.ySol, cx = this.centre.x, cz = this.centre.z; P.add(G);
      const A = Math.max(260, (b[2] - b[0]) / 2 + 150), B = Math.max(230, (b[3] - b[1]) / 2 + 150), R = Math.min(A, B) * 0.7, sens = A >= B ? 1 : -1; // au moins 150 m d'herbe autour du circuit
      this.demiStade = B + 25;
      // Tour du terrain : rectangle aux coins arrondis. x, z, la direction vers l'extérieur, et la vague du haut du stade : 1 au milieu des longs côtés, -1 aux deux bouts
      const tour = [], vague = (x, z) => { const u = ((x - cx) / A) ** 2, v = ((z - cz) / B) ** 2; return sens * (v - u) / (u + v); }, point = (x, z, a) => tour.push([x, z, Math.cos(a), Math.sin(a), vague(x, z)]);
      [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz], c) => {
        const X = cx + sx * (A - R), Z = cz + sz * (B - R); for (let k = 0; k <= 24; k++) { const a = (c + k / 24) * Math.PI / 2; point(X + Math.cos(a) * R, Z + Math.sin(a) * R, a); }
        const a = (c + 1) * Math.PI / 2, L = 2 * (c % 2 ? B - R : A - R); for (let k = 1; k < 16; k++) point(X + Math.cos(a) * R - Math.sin(a) * L * k / 16, Z + Math.sin(a) * R + Math.cos(a) * L * k / 16, a); // le côté droit qui suit
      });
      const N = tour.length, arc = [0]; for (let i = 0; i < N; i++) { const q = tour[(i + 1) % N]; arc.push(arc[i] + Math.hypot(q[0] - tour[i][0], q[1] - tour[i][1])); }
      const T = arc[N], lieu = (o, [r, y]) => [o[0] + o[2] * r, y0 + y + o[4] * 9 * S.borne((y - 34) / 40, 0, 1), o[1] + o[3] * r]; // un point du stade : recul et hauteur ; la vague ne touche que le haut
      const au = d => { d = (d % T + T) % T; let i = 0, j = N; while (j - i > 1) { const m = i + j >> 1; if (arc[m] <= d) i = m; else j = m; } const f = (d - arc[i]) / (arc[j] - arc[i]), p = tour[i], q = tour[j % N]; return p.map((w, k) => w + (q[k] - w) * f); };
      // L'ombre du stade. Dedans : tout ce que le soleil n'atteint pas par l'ouverture du toit. Dehors : celle de la coque, prise à six hauteurs ; elle ne va jamais à plus de 320 m du terrain
      const M = this._stade ||= { uni: { toit: { value: new THREE.Vector4() }, ombre: { value: new THREE.Vector4() } }, loin: { value: new THREE.Vector4() } }, uniOmbre = M.uni; // les matières servent à tous les stades : elles ne sont préparées qu'une fois
      uniOmbre.toit.value.set(cx, cz, A, B); M.loin.value.set(cx, cz, this.demiStade + 1200, 7000); this.ombreToit = uniOmbre.ombre.value.set(-SOLEIL.x / SOLEIL.y, -SOLEIL.z / SOLEIL.y, R, this.sansStade ? 0 : 1);
      const distance = (h, d) => `vec2 e=abs(q-toit.xy-ombre.xy*${h})-(toit.zw-ombre.z);float d=length(max(e,0.))+min(max(e.x,e.y),0.)-ombre.z-${d};`, SOMBRE = 'diffuseColor.rgb*=mix(vec3(1.),vec3(.5,.56,.66),';
      const DEDANS = `{${distance('94.', '45.')}${SOMBRE}smoothstep(-3.,3.,d)*ombre.w);}`, OMBRAGE = `{vec2 b=abs(q-toit.xy)-toit.zw;if(ombre.w>0.&&max(b.x,b.y)<320.){float m=1e5;for(int i=0;i<6;i++){${distance('float(i)*17.', '110.')}m=min(m,d);}${SOMBRE}(1.-smoothstep(-3.,3.,m))*ombre.w);}}`;
      const bord = d => tour.map(p => new THREE.Vector2(p[0] + p[2] * d, -(p[1] + p[3] * d))), sol = (g, y, mat, rang) => { const m = new THREE.Mesh(g, mat); m.rotation.x = -Math.PI / 2; m.position.y = y0 + y; m.receiveShadow = true; m.renderOrder = rang; P.add(m); }; // rang : l'herbe se dessine après tout le reste (voir renderOrder du ciel), donc rien n'est calculé sous la route et les tribunes
      // Pelouse, au même niveau que la route la plus basse : le décalage de profondeur (polygonOffset) laisse la route gagner sans la surélever
      sol(new THREE.ShapeGeometry(new THREE.Shape(bord(0.5))), 0, M.pelouse ||= grain(new THREE.MeshLambertMaterial({ color: HERBE, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 }), 'pelouse', TONTE + DEDANS, uniOmbre), 0.5);
      // Tout ce qui a la même matière va dans un seul tas, donc un seul dessin pour la carte graphique ; la couleur est dans les points
      const dur = new Tas(), lames = new Tas(), lueur = new Tas(), parvis = new Tas(), ruban = new Tas(true), sieges = new Tas(true), coque = new Tas(true), dome = new Tas(true), blanc = coul('#ffffff'), CYAN = '#5fdcff';
      // Bande qui fait tout le tour en suivant un profil de points [recul, hauteur, lumière ou couleur] ; avec une image, un motif de lu mètres sur lv mètres
      const bande = (pts, tas, teinte = blanc, lu = 9, lv = 9) => {
        const c = coul(teinte), nu = Math.round(T / lu), V = [0]; for (let k = 1; k < pts.length; k++) V.push(V[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        const clair = pts.map(q => q[2]?.isColor ? q[2] : c.clone().multiplyScalar(q[2] ?? 1)), L = tour.map(o => pts.map(q => lieu(o, q)));
        for (let i = 0; i < N; i++) for (let k = 1; k < pts.length; k++) { const p = L[i], q = L[(i + 1) % N], u = arc[i] / T * nu, v = arc[i + 1] / T * nu, a = V[k - 1] / lv, z = V[k] / lv; tas.facette(p[k - 1], q[k - 1], p[k], q[k], clair[k - 1], null, clair[k], tas.uv && [[u, a], [v, a], [u, z], [v, z]]); }
      };
      // Tribunes : des rangées de sièges vides, sans public, du bleu ardoise au gris clair. Une seule facette par étage : rangées, sièges et escaliers sont dans l'image, rien n'est modélisé
      const gradins = (a, b, bas, haut) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), B = coul(bas), H = coul(haut); bande([[...a, B], [...b, H]], sieges, blanc, 24, l / Math.round(l / 1.5) * 8); };
      // Bord du terrain, puis deux étages de tribunes séparés par des loges vitrées
      bande([[0, 0], [0, 3]], ruban, blanc, 96, 3); bande([[0, 3], [5, 3]], dur, '#eef3f6');
      gradins([5, 3], [42, 24], '#3f5884', '#6a86b8'); bande([[42, 24], [42, 31]], coque, blanc, 6, 7); bande([[42, 31, 0.5], [38, 31, 0.8]], dur, '#dfe5ea'); bande([[38, 31], [38, 34]], ruban, blanc, 96, 3);
      gradins([38, 34], [92, 72], '#6a86b8', '#c3d6f2'); bande([[92, 72, 0.8], [104, 72, 0.8]], dur, '#dfe5ea');
      // La coque : une courbe du sol jusqu'au bord du toit, opaque en bas, transparente au-dessus des tribunes
      const courbe = new THREE.SplineCurve([[98, -0.45], [108, 20], [115, 46], [112, 70], [97, 88], [73, 97], [45, 95]].map(q => new THREE.Vector2(...q))).getPoints(24).map(q => [q.x, q.y]), epaule = 14;
      bande(courbe.slice(0, epaule + 1), coque, blanc, 8, 8); bande(courbe.slice(epaule), dome, blanc, 8, 8);
      // Les lames. Chacune est posée en écaille sur la coque, son bord d'attaque décollé, et avance de TOURNE mètres en montant. 96 au plus : elles s'élargissent autour des grands circuits
      const nb = Math.min(96, Math.round(T / 34)), pas = T / nb, TOURNE = pas * 1.8, tranche = coul('#2b7fd0'), nor = courbe.map((q, i) => { const a = courbe[Math.max(0, i - 1)], z = courbe[Math.min(24, i + 1)], l = Math.hypot(z[0] - a[0], z[1] - a[1]); return [(z[1] - a[1]) / l, -(z[0] - a[0]) / l]; });
      for (let k = 0; k < nb; k++) { let av; for (let i = 0; i <= 24; i++) {
        const t = i / 24, d = k * pas + TOURNE * t * t, large = pas * (0.3 + 0.42 * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2)), p = (e, h) => lieu(au(e), [courbe[i][0] + nor[i][0] * h, courbe[i][1] + nor[i][1] * h]), ici = [p(d, 3.2), p(d + large / 2, 2.2), p(d + large, 0.5), p(d, 0.2)];
        if (av) { lames.facette(av[0], av[1], ici[0], ici[1], blanc); lames.facette(av[1], av[2], ici[1], ici[2], blanc); lueur.facette(av[3], av[0], ici[3], ici[0], tranche); } av = ici;
      } }
      // L'anneau de lumière au bord du toit, des rampes de projecteurs dessous, et le parvis
      bande([[47, 93], [43, 93], [43, 99], [47, 99]], dur, '#f7fafc'); bande([[42.9, 94.3], [42.9, 97.7]], lueur, CYAN); bande([[48, 92.6], [52, 93]], lueur, '#f2fbff');
      bande([[0.2, -0.45], [132, -0.45]], parvis); bande([[126, -0.4], [127.5, -0.4]], lueur, CYAN);
      const motif = (l, H, dessin) => { const c = document.createElement('canvas'); c.width = l; c.height = H; dessin(c.getContext('2d')); const t = image(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }, deux = { side: THREE.DoubleSide, vertexColors: true };
      M.verre ||= motif(128, 128, x => { const g = x.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#1c3b52'); g.addColorStop(1, '#3f7391'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.fillStyle = '#101c26'; x.fillRect(0, 0, 128, 5); x.fillRect(0, 0, 5, 128); });
      // 24 m de tribune sur 8 rangées, en gris : la couleur vient des points. Un escalier au bord, puis des sièges à peine différents les uns des autres
      M.sieges ||= new THREE.MeshLambertMaterial({ ...deux, map: motif(1024, 512, x => {
        for (let r = 0; r < 8; r++) {
          const y = r * 64, R = (c, a, b, l, h) => { x.fillStyle = c; x.fillRect(a, y + b, l, h); }; R('#8f959c', 0, 0, 1024, 64); R('#4b5058', 0, 46, 1024, 18); // la marche, puis l'ombre sous les sièges
          for (let k = 0; k < 22; k++) { const g = 226 + (r * 7 + k * 13 + r * k * 5) % 30, a = 72 + k * 43; R(`rgb(${g},${g},${g})`, a, 8, 37, 25); R('#ffffff', a, 8, 37, 4); R(`rgb(${g - 62},${g - 62},${g - 62})`, a, 33, 37, 15); } // dossier, son bord éclairé, assise
          R('#e9ecef', 8, 0, 52, 32); R('#a9aeb4', 8, 32, 52, 32);
        }
      }) });
      const verre = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: M.verre, roughness: 0.15, metalness: 0.3, transparent: o < 1, opacity: o });
      (M.ruban ||= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })).map = motif(2048, 64, x => { // panneaux lumineux, marques inventées ; redessinés à chaque stade, car la police du site arrive après le premier
        [['IA CIRCUIT', '#1d4fc4', '#fff'], ['NEURONE', '#0b151d', '#6fe0ff'], ['TURBO 300', '#e9f1f8', '#1d4fc4'], ['VIRAGE', '#0b151d', '#fff']].forEach(([m, f, e], k) => { x.fillStyle = f; x.fillRect(k * 512, 0, 512, 64); x.fillStyle = e; x.font = '700 52px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m, k * 512 + 256, 35); });
      });
      for (const [tas, mat] of [[dur, M.dur ||= new THREE.MeshLambertMaterial(deux)], [lames, M.lames ||= new THREE.MeshLambertMaterial({ color: '#eaeff3', emissive: '#333d47', side: THREE.DoubleSide })], [lueur, M.lueur ||= new THREE.MeshBasicMaterial({ ...deux, toneMapped: false })],
        [parvis, M.parvis ||= grain(new THREE.MeshLambertMaterial({ color: '#59646d', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 }), 'parvis', OMBRAGE, uniOmbre)], [ruban, M.ruban], [sieges, M.sieges], [coque, M.coque ||= verre(1)], [dome, M.dome ||= verre(0.28)]]) { const m = new THREE.Mesh(tas.forme(), mat); if (tas === parvis) m.renderOrder = 0.5; G.add(m); }
      G.visible = !this.sansStade;
      // Dehors : la même herbe jusqu'à l'horizon, rien d'autre. Son décalage de profondeur doit rester plus grand que celui de la pelouse, sinon elle passe devant vue de haut ou de loin
      // Deux morceaux : un disque autour du stade, troué là où est la pelouse, et une couronne jusqu'à 400 km, car un seul disque aussi grand manquerait de précision de près
      // Une légère brume fond l'herbe lointaine dans le ciel. Elle ne touche que cette herbe, loin du stade ET loin de la caméra : le stade et le circuit restent nets, même vus de très loin. loin : centre, début, épaisseur en mètres
      const pre = M.pre ||= grain(new THREE.MeshLambertMaterial({ color: HERBE, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 16 }), 'pre', TONTE + OMBRAGE,
        { ...uniOmbre, loin: M.loin, ciel: { value: new THREE.Vector4(...coul(HORIZON).convertLinearToSRGB().toArray(), 1) } },
        'float d=min(distance(oeil,vMonde),distance(vMonde.xz,loin.xy));gl_FragColor.rgb=mix(ciel.rgb,gl_FragColor.rgb,exp(-max(d-loin.z,0.)/loin.w));');
      const disque = new THREE.Shape().absarc(cx, -cz, 6000, 0, Math.PI * 2); disque.holes.push(new THREE.Path(bord(-3))); const couronne = new THREE.RingGeometry(6000, 4e5, 64); couronne.translate(cx, -cz, 0);
      for (const g of [new THREE.ShapeGeometry(disque, 32), couronne]) sol(g, -0.6, pre, 0.6);
    }
    tableau(haut, bas) { // ce qu'affichent les écrans géants posés sur le circuit ; sans aucun écran, le texte est juste retenu
      this.lignesEcran = [haut, bas]; if (!this.cEcran) return; const x = this.cEcran.getContext('2d'); x.fillStyle = '#0d1a22'; x.fillRect(0, 0, 1024, 448); x.fillStyle = '#d42a22'; x.fillRect(0, 0, 1024, 26); x.fillRect(0, 422, 1024, 26);
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = '700 150px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillText(haut, 512, bas ? 160 : 232, 980); x.fillStyle = '#ffc81e'; x.font = '700 110px "Saira Semi Condensed", "Arial Narrow", sans-serif'; x.fillText(bas, 512, 315, 980); this.tEcran.needsUpdate = true;
    }
    // Zones de points, posées à plat sur la route : vertes si elles récompensent, rouges si elles punissent.
    zones(liste, vif) { // vif : pendant qu'on peint, bien visibles
      if (this.mZones) { this.s.remove(this.mZones); this.mZones.geometry.dispose(); this.mZones.material.dispose(); this.mZones = null; }
      const p = this.p, pos = [], col = [], vert = coul('#17c553'), rouge = coul('#f0301a');
      const pres = (x, z, de, a) => { let m = de, d = Infinity; for (let i = de; i <= a; i++) { const j = (i + p.n * 9) % p.n; if (p.looping && p.looping[j]) continue; const c = (p.x[j] - x) ** 2 + (p.z[j] - z) ** 2; if (c < d) { d = c; m = j; } } return m; };
      liste.forEach((q, rang) => {
        const k = rang, m = S.morceau(p, q), f = Math.ceil(q.r / p.pas) + 3, demi = p.demi[m]; if (Math.abs(S.ecart(p, m, q.x, q.z)) > demi + q.r) return;
        const pt = (x, z) => { const i = pres(x, z, m - f, m + f), l = (x - p.x[i]) * p.dx[i] + (z - p.z[i]) * p.dz[i], c = p.ch ? p.ch[i] : 1, e = S.borne(S.ecart(p, i, x, z) / c, -demi, demi); if (c < 1) { const q = S.lieu(p, i, e), k = 0.05 + rang % 40 * 0.0005; return [q[0] + p.dx[i] * l - p.dz[i] * p.dev[i] * k, q[1] + c * k, q[2] + p.dz[i] * l + p.dx[i] * p.dev[i] * k]; } const X = p.x[i] + p.dx[i] * l - p.dz[i] * e, Z = p.z[i] + p.dz[i] * l + p.dx[i] * e; return [X, S.hauteur(p, i, X, Z) + 0.05 + k % 40 * 0.0005, Z]; };
        const o = pt(q.x, q.z), t = Array.from({ length: 21 }, (_, j) => pt(q.x + Math.cos(j * Math.PI / 10) * q.r, q.z + Math.sin(j * Math.PI / 10) * q.r)), c = q.p > 0 ? vert : rouge;
        for (let j = 0; j < 20; j++) { pos.push(...o, ...t[j + 1], ...t[j]); for (let u = 0; u < 3; u++) col.push(c.r, c.g, c.b); }
      });
      if (!pos.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      this.mZones = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: vif ? 0.85 : 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); this.s.add(this.mZones);
    }
    arche(p, G, i, mot, fond, damier) { // damier : la ligne d'arrivée
      const t = document.createElement('canvas'); t.width = 1024; t.height = 128; const c = t.getContext('2d');
      c.fillStyle = fond; c.fillRect(0, 0, 1024, 128); if (damier) for (const x of [0, 800]) for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) & 1 ? '#10222e' : '#fff'; c.fillRect(x + a * 32, b * 32, 32, 32); }
      c.fillStyle = '#fff'; c.font = '700 86px "Saira Semi Condensed", "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mot, 512, 68);
      const tex = image(t);
      const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: damier ? '#10222e' : fond }), l = p.demi[i] * 2 * Math.hypot(p.ch ? p.ch[i] : 1, p.dev ? p.dev[i] : 0), { cote, haut, rayon, bandeau, epais } = S.PORTE, L = l + cote * 2 + rayon * 2; // l : largeur de la route, mesurée le long du dévers
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rayon, rayon, haut, 20), mat); m.position.set(s * (L / 2), haut / 2, 0); m.castShadow = true; g.add(m); }
      const face = new THREE.MeshBasicMaterial({ map: tex }), ban = new THREE.Mesh(new THREE.BoxGeometry(L + rayon * 2, bandeau, epais), [mat, mat, mat, mat, face, face]); ban.position.y = haut + bandeau / 2; ban.castShadow = true; g.add(ban);
      if (damier) { const d = document.createElement('canvas'); d.width = 256; d.height = 32; const k = d.getContext('2d'); for (let a = 0; a < 16; a++) for (let b = 0; b < 2; b++) { k.fillStyle = (a + b) & 1 ? '#10222e' : '#fff'; k.fillRect(a * 16, b * 16, 16, 16); }
        const dm = new THREE.Mesh(new THREE.PlaneGeometry(l, l / 8), new THREE.MeshLambertMaterial({ map: image(d) })); dm.rotation.x = -Math.PI / 2; dm.position.y = 0.06; dm.receiveShadow = true; g.add(dm); }
      g.position.set(p.x[i], p.h[i], p.z[i]); g.rotation.order = 'YXZ'; g.rotation.y = Math.atan2(p.dx[i], p.dz[i]); if (p.dev) g.rotation.z = p.angle[i] * Math.PI / 180;
      if (p.looping && p.looping[i]) { const a = Math.atan2(p.ls[i], p.lc[i]); g.rotation.z = 0; g.rotation.x = -a; } G.add(g); // dans un looping, d'équerre sur la route, même la tête en bas
    }

    /* ---------- Voitures ---------- */
    modele(geo) {
      for (const k of ['peinture', 'sombre']) if (this[k]) { this.s.remove(this[k]); this[k].geometry.dispose(); this[k].material.dispose(); this[k].dispose(); this[k] = null; }
      for (const k of ['peinture', 'sombre']) {
        if (!geo[k]) continue;
        const m = this[k] = new THREE.InstancedMesh(geo[k], new THREE.MeshStandardMaterial({ color: k === 'sombre' ? '#15191d' : '#ffffff', roughness: k === 'sombre' ? 0.6 : 0.34, metalness: 0, envMapIntensity: k === 'sombre' ? 0.6 : 0.4 }), MAX);
        m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; this.s.add(m);
        m.material.vertexColors = !!geo[k].attributes.color; if (k === 'sombre') { if (m.material.vertexColors) m.material.color.set('#ffffff'); this.roues = rouler(geo[k], MAX); m.geometry = this.roues.geo; pneus(m.material, geo.jante); }
        if (k === 'peinture') m.setColorAt(0, coul('#fff')); // avant count = 0 : la place des couleurs est réservée ici
        m.count = 0;
      }
      // Les fantômes : les IA quand quelqu'un conduit. D'abord leur profondeur seule, sinon on verrait l'intérieur de la caisse, puis leur couleur ; un peu en retrait : dans la voiture de la personne, ils ne scintillent pas.
      if (this.spectres) for (const m of this.spectres) { this.s.remove(m); if (m.geometry.attributes.tour) m.geometry.dispose(); m.material.dispose(); m.dispose(); }
      this.rouesF = geo.sombre ? rouler(geo.sombre, FANTOMES) : null;
      const S0 = this.spectres = ['peinture', 'sombre'].filter(k => geo[k]).flatMap(k => [0, 1].map(passe => {
        const o = this[k].material, m = new THREE.InstancedMesh(k === 'sombre' ? this.rouesF.geo : geo[k], new THREE.MeshStandardMaterial({ color: o.color, vertexColors: o.vertexColors, roughness: o.roughness, envMapIntensity: o.envMapIntensity, transparent: true, opacity: 0.42, colorWrite: !!passe, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: passe ? 4 : 8 }), FANTOMES);
        if (k === 'sombre') pneus(m.material, geo.jante); m.renderOrder = passe - 2; m.frustumCulled = false; if (k === 'peinture') m.setColorAt(0, coul('#fff')); m.count = 0; this.s.add(m); return m; // avant la fumée
      })); for (const m of S0) { m.instanceMatrix = S0[0].instanceMatrix; if (m.instanceColor) m.instanceColor = S0[0].instanceColor; }
      if (this.poste) { this.s.remove(this.poste.g); this.vider(this.poste.g); } this.poste = new Poste(geo.poste || 'gt'); this.poste.g.visible = false; this.s.add(this.poste.g);
      if (this.peinture && this.sombre) this.sombre.instanceMatrix = this.peinture.instanceMatrix; // mêmes positions : calculées et envoyées une seule fois
    }
    place(v, f, monde, sortie) { // position affichée d'une voiture, éliminée ou non : sim.js l'a calculée
      sortie.x = v.px + (v.x - v.px) * f; sortie.y = v.py + (v.y - v.py) * f; sortie.z = v.pz + (v.z - v.pz) * f; sortie.nx = v.nx; sortie.ny = v.ny; sortie.nz = v.nz; return sortie;
    }
    // Comment la caisse est tournée : le nez suit l'angle a (vu du ciel), le haut suit la suspension de sim.js. Dans this.q et this.e.
    orienter(v, a, f) {
      const x = v.pnx + (v.nx - v.pnx) * f, y = v.pny + (v.ny - v.pny) * f, z = v.pnz + (v.nz - v.pnz) * f, l = Math.hypot(x, y, z) || 1, h = this.haut.set(x / l, y / l, z / l), s = Math.sin(a), c = Math.cos(a), k = Math.abs(h.y) + 1e-6, n = this.nez; if (this.p.ch3 || v.vrille) { n.set(v.pfx + (v.fx - v.pfx) * f, v.pfy + (v.fy - v.pfy) * f, v.pfz + (v.fz - v.pfz) * f); n.addScaledVector(h, -n.dot(h)).normalize(); } else n.set(s * k, -(s * h.x + c * h.z) * (h.y < 0 ? -1 : 1), c * k).normalize(); // sur un mur ou en vrille, l'angle vu du ciel ne suffit plus
      this.e.setFromQuaternion(this.q.setFromRotationMatrix(this.rot.makeBasis(this.v.crossVectors(h, n), h, n)));
    }
    // couleurs : fonction (voiture, rang) -> THREE.Color ; ordre : voitures de la première à la dernière ; bord : la voiture dans laquelle on est assis, ou null
    voitures(monde, ordre, f, couleur, bord) {
      this.bouger(Math.max(0, monde.t - (1 - f) * S.DT)); if (!leger) this.effets.avancer(this, monde, ordre, f);
      const ts = monde.t - (1 - f) * S.DT, dt = monde === this.mondeVu ? S.borne(ts - this.tVu, 0, 0.02) : 0, lisse = 1 - Math.exp(-dt * 18); this.mondeVu = monde; this.tVu = ts; // dt : au plus 0,02 s par image, sinon en accéléré les roues sembleraient tourner à l'envers
      const P = {}, O = bord && this.place(bord, f, monde, {}), oa = bord && bord.pa + (bord.a - bord.pa) * f, n = Math.min(MAX, ordre.length), duel = ordre.some(v => v.humain), S0 = this.spectres; let k = 0, fant = 0;
      const vus = leger && (this.tronc ||= new THREE.Frustum()).setFromProjectionMatrix(this.m.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)), bulle = this.bulle ||= new THREE.Sphere(new V3(), 15); // ce que montrait l'image d'avant, avec de la marge
      for (let r = n - 1; r >= 0; r--) {
        const v = ordre[r]; this.place(v, f, monde, P); if (!v.mort) { v.roule = (v.roule || 0) + 9 * Math.tanh(v.v / 9) * dt; v.braque = (v.braque || 0) + (v.volant - (v.braque || 0)) * lisse; } if (vus && v !== bord && !vus.intersectsSphere((bulle.center.set(P.x, P.y, P.z), bulle))) continue;
        if (O && v !== bord) { const x = P.x - O.x, z = P.z - O.z, s = Math.sin(oa), c = Math.cos(oa); if (Math.abs(x * c - z * s) < 2.1 && Math.abs(x * s + z * c) < 5.5 && Math.abs(P.y - O.y) < 3) continue; } // les voitures se traversent : celles qui sont dans la nôtre boucheraient la vue
        const a = v.pa + (v.a - v.pa) * f; this.orienter(v, a, f);
        if (v === bord) { this.bord = { x: P.x, y: P.y, z: P.z, a, tangue: this.e.x, roule: this.e.z, q: this.q.clone() }; this.poste.peinture.color.copy(couleur(v, r)); this.poste.roues.mettre(0, v); this.poste.roues.envoyer(); continue; }
        this.m.compose(this.v.set(P.x, P.y + 0.04 * (Math.exp(-r / 270) - 1), P.z), this.q, this.un); // la première a les roues pile sur la route ; les autres s'enfoncent un peu, de 4 cm au plus, pour que des voitures superposées ne scintillent pas
        if (duel && !v.humain && fant < FANTOMES) { S0[0].setMatrixAt(fant, this.m); if (S0[0].instanceColor) S0[0].setColorAt(fant, couleur(v, r)); if (this.rouesF) this.rouesF.mettre(fant, v); fant++; continue; }
        (this.peinture || this.sombre).setMatrixAt(k, this.m);
        if (this.peinture) this.peinture.setColorAt(k, couleur(v, r)); if (this.sombre) this.roues.mettre(k, v);
        k++;
      }
      for (const g of [this.peinture, this.sombre]) if (g) { g.count = k; g.instanceMatrix.needsUpdate = true; if (g.instanceColor) g.instanceColor.needsUpdate = true; } if (this.sombre) this.roues.envoyer(); if (fant && this.rouesF) this.rouesF.envoyer();
      for (const m of S0) { m.count = fant; if (fant) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
    }
    sansVoitures() { for (const g of [this.peinture, this.sombre, ...this.spectres]) if (g) g.count = 0; this.effets.montrer(false); this.lignes.visible = this.chocs.visible = false; }
    rayons(v, f, monde, visible) {
      this.lignes.visible = this.chocs.visible = visible; if (!visible) return;
      const P = this.place(v, f, monde, {}), a = v.pa + (v.a - v.pa) * f, L = this.lignes.geometry.attributes.position, C = this.chocs.geometry.attributes.position, an = v.cerveau.angles;
      const p = this.p, B = p.looping && p.looping[v.idx] && !v.herbe && !v.vol ? monde.regarder(v, this.vus ||= new Float64Array(64)) : null, D = B || p.ch3 && monde.deplier(v); if (D) this.orienter(v, a, f);
      an.forEach((b, i) => {
        if (D) { const d = B ? Math.min(5, B[i] * Sim.PORTEE) : Sim.rayon(this.p, D.x, D.z, D.a - b), q = this.v.crossVectors(this.nez, this.haut).multiplyScalar(Math.sin(b)).addScaledVector(this.nez, Math.cos(b)).multiplyScalar(d), h = this.haut, x = P.x + h.x * 0.6, y = P.y + h.y * 0.6, z = P.z + h.z * 0.6; L.setXYZ(i * 2, x, y, z); L.setXYZ(i * 2 + 1, x + q.x, y + q.y, z + q.z); C.setXYZ(i, x + q.x, y + q.y, z + q.z); return; }
        const d = Sim.rayon(this.p, P.x, P.z, a - b), x = P.x + Math.sin(a - b) * d, z = P.z + Math.cos(a - b) * d;
        const y = P.y + 0.6 - (v.nx * (x - P.x) + v.nz * (z - P.z)) / Math.max(0.3, v.ny); // dans le plan de la voiture
        L.setXYZ(i * 2, P.x, P.y + 0.6, P.z); L.setXYZ(i * 2 + 1, x, y, z); C.setXYZ(i, x, y, z);
      });
      this.lignes.geometry.setDrawRange(0, an.length * 2); this.chocs.geometry.setDrawRange(0, an.length); L.needsUpdate = C.needsUpdate = true;
    }

    /* ---------- Caméra ---------- */
    optique(angle, pres, bord) { this.vise.value.w = 0; const c = this.cam; c.up.set(0, 1, 0); this.poste.g.visible = bord; if (c.fov !== angle || c.near !== pres) { c.fov = angle; c.near = pres; c.updateProjectionMatrix(); } }
    // Vue pilote : les yeux dans la voiture v (après voitures(), qui donne sa position). La tête subit l'accélération et regarde vers la sortie du virage.
    aBord(v, monde, dt, calme) {
      const V = this.vue, B = this.bord, p = this.p, g = this.poste, neuf = !V.pret || V.qui !== v, T = neuf ? V.tete = { tangue: B.tangue, roule: B.roule, regard: 0, x: 0, z: 0 } : V.tete, k = q => neuf ? 1 : 1 - Math.exp(-dt * q), vers = (c, but, q) => { T[c] += (but - T[c]) * k(q); };
      V.pret = true; V.qui = v; V.cap = B.a; V.cible.set(B.x, B.y, B.z); V.dist = S.borne(V.dist, 10, 36); if (!V.tenu) { V.lacet *= 1 - k(5); V.tangage += (0.27 - V.tangage) * k(5); }
      vers('tangue', B.tangue, 12); vers('roule', B.roule, 9); this.boucler(p.looping && p.looping[v.idx] && !v.herbe, dt);
      const L = [p, ...(p.annexes || [])].some(q => q.looping); if (L) V.qBord = neuf || !V.qBord ? B.q.clone() : V.qBord.slerp(B.q, k(14)); // avec un looping, les angles vus du ciel sautent d'un coup : la tête suit la voiture en entier
      let r = 0; if (!v.herbe && !v.mort && !(p.looping && p.looping[v.idx])) { // la route où la voiture sera dans une demi-seconde environ
        const j = v.idx + Math.round((8 + v.v * 0.5) / p.pas), i = p.ouvert ? Math.min(j, p.n - 1) : j % p.n, x = p.x[i] - B.x, z = p.z[i] - B.z; r = Math.atan2(x, z) - B.a; r = Math.atan2(Math.sin(r), Math.cos(r)); r = Math.abs(r) > 1.2 || x * x + z * z < 25 ? 0 : S.borne(r * 0.55, -0.35, 0.35); }
      vers('regard', r, 4); const fort = v.mort ? 0 : Math.min(v.v / 25, 1); vers('x', v.volant * fort * 0.035, 5); vers('z', -v.gaz * fort * 0.03, 5);
      const s = calme ? 0 : fort * (v.vol ? 0 : v.herbe ? 0.012 : 0.0016), t = monde.t, o = g.oeil; // vibrations, plus fortes dans l'herbe
      g.regler(v, monde.auto.vitesseMax, k(18));
      g.g.position.set(B.x, B.y, B.z); if (L) g.g.quaternion.copy(V.qBord); else g.g.quaternion.setFromEuler(this.e.set(T.tangue, B.a, T.roule)); g.g.updateMatrixWorld();
      this.cam.position.set(o[0] + T.x + s * 0.5 * Math.sin(t * 47), o[1] + s * Math.sin(t * 61), o[2] + T.z).applyMatrix4(g.g.matrixWorld);
      this.cam.quaternion.copy(g.g.quaternion).multiply(this.q.setFromEuler(this.e.set(S.borne(V.tangage - 0.27, -0.6, 0.9) - 0.1, Math.PI + T.regard - V.lacet, T.x * 0.8)));
      this.optique(62 + (V.dist - 19) * 1.4 + (this.cam.aspect < 1 ? 14 : 0), 0.06, true); this.ciel.position.copy(this.cam.position); this.ombre(V.cible, 60);
    }
    boucler(oui, dt) { // V.boucle passe de 0 à 1 dans un looping ; l'œil s'y habitue à l'ombre : le dessous est mieux éclairé, sinon la route est noire en haut
      const V = this.vue; V.boucle = (V.boucle || 0) + ((oui ? 1 : 0) - (V.boucle || 0)) * (1 - Math.exp(-dt * 5)); this.jour.groundColor.set('#86805f').lerp(this.ombreClaire ||= coul('#d9d4d2').multiplyScalar(2.4), V.boucle);
    }
    camera(mode, cible, cap, dt) { // cible : {x,y,z}
      this.optique(50, 1, false);
      const V = this.vue, k = V.pret ? 1 - Math.exp(-dt * (mode === 'tete' ? 6 : 2.5)) : 1;
      const fixe = mode === 'circuit' || mode === 'stade'; if (fixe) { cible = this.centre; cap = 0; }
      V.cible.lerp(this.v.set(cible.x, cible.y, cible.z), k);
      let d = cap - V.cap; d = Math.atan2(Math.sin(d), Math.cos(d)); V.cap += d * (V.pret ? 1 - Math.exp(-dt * (mode === 'tete' ? 3 : 0.7)) : 1);
      V.pret = true;
      const a = (fixe ? 0 : V.cap + Math.PI) + V.lacet, base = mode === 'stade' ? this.demiStade / 24 : fixe ? this.etendue * (1.16 / Math.min(1.25, this.cam.aspect)) / 24 : 1, D = V.dist * base;
      const n = V.haut ||= new V3(0, 1, 0), p = !fixe && this.p.ch3 && cible.ny !== undefined ? S.borne((0.8 - cible.ny) / 0.5, 0, 1) * 0.75 : 0; n.lerp(this.v.set((cible.nx || 0) * p, 1 - p + (cible.ny || 0) * p, (cible.nz || 0) * p).normalize(), 1 - Math.exp(-dt * 4)).normalize(); // sur une route en mur, la caméra penche avec la voiture
      const u = 1.5 + Math.sin(V.tangage) * D; this.cam.up.copy(n); this.boucler(cible.nez, dt); this.cam.position.set(V.cible.x + Math.sin(a) * Math.cos(V.tangage) * D + n.x * u, V.cible.y + n.y * u, V.cible.z + Math.cos(a) * Math.cos(V.tangage) * D + n.z * u);
      const vu = this.vu ||= new V3(); vu.copy(V.cible).addScaledVector(n, 1.5);
      if (cible.nez) { const B = V.dans ||= { o: new V3(), v: new V3(), n: new V3() }, R = cible.rayon, l = Math.min(Math.cos(V.tangage) * D, R * 0.65), h = Math.min(u, R * 0.42); B.n.set(cible.nx, cible.ny, cible.nz); B.v.set(cible.x, cible.y, cible.z).addScaledVector(B.n, 1.5); B.o.set(cible.x, cible.y, cible.z).addScaledVector(cible.nez, -l).addScaledVector(B.n, h); } // dans un looping, elle suit la voiture la tête en bas, sans sortir du cercle
      if (V.boucle > 0.01 && V.dans) { const w = V.boucle * V.boucle * (3 - 2 * V.boucle); this.cam.position.lerp(V.dans.o, w); vu.lerp(V.dans.v, w); this.cam.up.lerp(V.dans.n, w).normalize(); }
      this.cam.position.y = Math.max(this.cam.position.y, this.ySol + 1.5); // jamais sous l'herbe
      if (!fixe) this.vise.value.set(V.cible.x, V.cible.y + 1, V.cible.z, 7);
      this.ciel.position.copy(this.cam.position);
      this.cam.lookAt(vu);
      this.ombre(V.cible, Math.min(fixe ? this.etendue * 0.6 : Math.max(60, D * 1.6), 320));
    }
    // La vue du moment, au format de libre() : la visite commence là où on regardait
    pose() {
      const c = this.cam, d = c.getWorldDirection(new V3()), dist = this.poste.g.visible ? 15 : c.position.distanceTo(this.vue.cible), o = c.position;
      return { x: o.x + d.x * dist, y: o.y + d.y * dist, z: o.z + d.z * dist, lacet: Math.atan2(-d.x, -d.z), tangage: S.borne(Math.asin(-d.y), 0.08, 1.5), dist };
    }
    // Caméra de l'éditeur et de la visite libre : tourne autour du point { x, y, z } du terrain
    libre(C, peint) { // peint : sans les tunnels, pour voir la route
      if (this.vue.boucle) this.boucler(false, 9);
      this.optique(50, 1, false); if (peint) this.vise.value.w = -1;
      const k = Math.cos(C.tangage) * C.dist, c = this.v.set(C.x, C.y, C.z); this.cam.position.set(C.x + Math.sin(C.lacet) * k, Math.max(this.ySol + 3, C.y + Math.sin(C.tangage) * C.dist), C.z + Math.cos(C.lacet) * k);
      this.ciel.position.copy(this.cam.position); this.cam.lookAt(c); this.cam.updateMatrixWorld(); this.ombre(c, Math.min(Math.max(60, C.dist * 0.9), 320));
    }
    visee(a, b, l, h) { (this.oeil ||= new THREE.Raycaster()).setFromCamera({ x: a / l * 2 - 1, y: 1 - b / h * 2 }, this.cam); return this.oeil.ray; }
    ombre(cible, r) { // l'ombre du soleil autour de ce qu'on regarde
      const so = this.soleil; so.target.position.copy(cible); so.position.copy(cible).addScaledVector(SOLEIL, 330);
      if (Math.abs((this.rOmbre || 0) - r) > 8) { this.rOmbre = r; so.shadow.normalBias = r * 0.0012; Object.assign(so.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 700 }); so.shadow.camera.updateProjectionMatrix(); }
    }
    taille(l, h) { const e = devicePixelRatio || 1; this.r.setPixelRatio(leger ? Math.min(1.5, e, Math.sqrt(1.5e6 / (l * h))) * this.finesse : Math.min(2, e)); // en mode performance, 1,5 million de points au plus
       this.r.setSize(l, h, false); this.cam.aspect = l / h; this.cam.updateProjectionMatrix(); }
    dessiner() { this.r.render(this.s, this.cam); }
    /* ---------- Maquettes de l'éditeur : une pièce seule, photographiée pour sa tuile ---------- */
    maquette(p, nu, fleche) {
      const G = new THREE.Group(); G.userData.sol = p.sol; this.route(p, G, nu); if (p.cubes.length) { G.userData.cubes = true; this.cubes(p, G); } if (!fleche) return G;
      const i = p.arrivee, m = new THREE.Mesh(new THREE.ConeGeometry(7, 13, 4), new THREE.MeshBasicMaterial({ color: '#ffb400', toneMapped: false })); m.geometry.rotateY(Math.PI / 4); m.geometry.scale(1, 1, 0.3); m.geometry.rotateX(Math.PI / 2);
      m.position.set(p.x[i] + p.dx[i] * 7, p.h[i] + 1.5, p.z[i] + p.dz[i] * 7); m.rotation.y = Math.atan2(p.dx[i], p.dz[i]); G.add(m); return G;
    }
    // Dessine la maquette G dans une petite toile 2D, en passant par un coin de la vue : à appeler juste avant dessiner(), qui le recouvre.
    photographier(G, toile, lacet, tangage) {
      const vise = this.vise.value.w;
      if (!this.vitrine) { const s = this.vitrine = new THREE.Scene(), so = new THREE.DirectionalLight('#ffd9ac', 1.95), pre = new THREE.Mesh(new THREE.CircleGeometry(3000, 40), new THREE.MeshBasicMaterial({ color: '#7fb052', toneMapped: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 })); so.position.copy(SOLEIL); pre.rotation.x = -Math.PI / 2; this.preV = pre; s.background = coul('#bfe0f2'); s.environment = this.s.environment; s.add(new THREE.HemisphereLight('#cfe4ff', '#7c8a5c', 0.95), so, pre); this.camV = new THREE.PerspectiveCamera(30, 1, 1, 6000); }
      const l = toile.width, h = toile.height, r = this.r, d = r.domElement, e = r.getPixelRatio(), c = this.camV; if (l > d.width || h > d.height) return false;
      const F = new V3(Math.sin(lacet) * Math.cos(tangage), -Math.sin(tangage), Math.cos(lacet) * Math.cos(tangage)), R = new V3(-Math.cos(lacet), 0, Math.sin(lacet)), U = new V3().crossVectors(R, F); // devant, droite et haut de l'appareil photo
      if (!G.userData.cadre) { const b = G.userData.boite || new THREE.Box3().setFromObject(G), m = b.getCenter(new V3()), T = Math.tan(Math.PI / 12), v = new V3(); let D = 0; for (let k = 0; k < 8; k++) { v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : Math.max(0, b.min.y), k & 4 ? b.max.z : b.min.z).sub(m); D = Math.max(D, Math.abs(v.dot(R)) / (T * l / h) - v.dot(F), Math.abs(v.dot(U)) / T - v.dot(F)); } G.userData.cadre = { m, D: D * 1.03 }; }
      const { m, D } = G.userData.cadre; c.aspect = l / h; c.updateProjectionMatrix(); c.position.copy(m).addScaledVector(F, -D); c.lookAt(m); this.preV.position.y = G.userData.sol; this.vitrine.add(G);
      r.setViewport(0, 0, l / e, h / e); r.setScissor(0, 0, l / e, h / e); r.setScissorTest(true); this.vise.value.w = 0; r.render(this.vitrine, c); this.vise.value.w = vise; toile.getContext('2d').drawImage(d, 0, d.height - h, l, h, 0, 0, l, h);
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
    if (r.sombre) { const q = r.sombre.attributes; for (let i = 0; i < q.pneu.count; i++) q.pneu.setX(i, q.position.getY(i) < 0.75 && Math.abs(q.position.getX(i)) > 0.5 ? 1 : 0); } // ses pneus : ce qui est noir, en bas et sur les côtés
    r.triangles = tous.reduce((s, g) => s + g.attributes.position.count / 3, 0); return r;
  }
  window.Vue3D = { COUL_CUBES, PLAQUES, SOLS, JAUNE, BLEU, Scene3D, MODELES, lireGLB, ajuster };
})();
