/* Kryształ (v4, sekcja 5 – kontakt): surowa, nieregularna bryła minerału –
   wydłużona, zwężająca się ku górze, z ostrymi grzbietami i odłamanymi ścianami.
   Powierzchnia: czarna skała przechodząca w ciemnoczerwony, prześwitujący minerał, który żarzy się
   od środka (czerwień lasera); całość mokro połyskuje (clearcoat). Laser owija ją osobną nicią. */

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';

/* szum wartości 3D + fBm / grzbiety – nieregularny jak skała */
function hash(i, j, k, s) {
    let n = (i * 374761393 + j * 668265263 + k * 1274126177 + s * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1;
}
function noise3(x, y, z, s) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
        l(l(hash(xi, yi, zi, s), hash(xi + 1, yi, zi, s), u), l(hash(xi, yi + 1, zi, s), hash(xi + 1, yi + 1, zi, s), u), v),
        l(l(hash(xi, yi, zi + 1, s), hash(xi + 1, yi, zi + 1, s), u), l(hash(xi, yi + 1, zi + 1, s), hash(xi + 1, yi + 1, zi + 1, s), u), v), w);
}
function fbm(p, s, oct, f0) {
    let sum = 0, a = 1, f = f0, n = 0;
    for (let i = 0; i < oct; i++) { sum += noise3(p.x * f, p.y * f, p.z * f, s + i * 31) * a; n += a; a *= 0.5; f *= 2.1; }
    return sum / n;
}
function ridged(p, s, oct, f0) {
    let sum = 0, a = 1, f = f0, n = 0;
    for (let i = 0; i < oct; i++) { const r = 1 - Math.abs(noise3(p.x * f, p.y * f, p.z * f, s + 97 + i * 53)); sum += r * r * a; n += a; a *= 0.5; f *= 2.2; }
    return sum / n;
}

function rockGeometry(seed = 5) {
    let g = new THREE.IcosahedronGeometry(1, 7);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g);
    const p = g.attributes.position, d = new THREE.Vector3(), v = new THREE.Vector3();
    const col = new Float32Array(p.count * 3);
    // płaszczyzny przełomu – płaskie, ale chropowate ściany jak na odłamanym minerale
    const cuts = [[0.8, 0.25, 0.5, 0.55], [-0.6, 0.35, 0.7, 0.6], [0.1, 0.2, -1, 0.62], [-0.9, -0.1, -0.3, 0.6]]
        .map(([x, y, z, c]) => [new THREE.Vector3(x, y, z).normalize(), c]);
    for (let i = 0; i < p.count; i++) {
        d.fromBufferAttribute(p, i);
        const k = 1 + fbm(d, seed, 4, 1.1) * 0.32 + (ridged(d, seed, 4, 2.6) - 0.45) * 0.22;
        v.copy(d).multiplyScalar(k);
        for (const [n, c] of cuts) { const t = v.dot(n); if (t > c) v.addScaledVector(n, -(t - c) * 0.9); }
        // wydłużony, zwężający się ku górze (szpic)
        const y = v.y;
        const taper = y > 0 ? 1 - y * 0.55 : 1 - (-y) * 0.15;
        v.x *= 0.62 * taper; v.z *= 0.55 * taper; v.y = y * 1.35;
        v.addScaledVector(d, fbm(d, seed + 9, 3, 11) * 0.03); // drobna chropowatość
        p.setXYZ(i, v.x, v.y, v.z);
        // czarna skała ↔ ciemnoczerwony minerał (r = ile "żaru" w tym miejscu)
        const red = THREE.MathUtils.smoothstep(fbm(d, seed + 3, 3, 1.6), 0.08, 0.32);
        col.set([red, 0, 0], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
}

function grainTexture() {
    const N = 256, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d'), img = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
        const v = 110 + Math.random() * 120 * (Math.random() < 0.15 ? 1 : 0.35);
        img.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 6);
    return t;
}

/* Naturalny kryształ: otoczka wypukła losowych punktów na nieregularnej, wydłużonej bryle –
   płaskie ściany różnej wielkości pod różnymi kątami (jak wyjęty ze złoża), jeden wyraźny,
   lekko przekrzywiony szpic u góry i krótszy, odłamany spód. Powtarzalny (stały seed). */
function gemGeometry(seed = 7) {
    let s = seed >>> 0;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pts = [];
    for (let i = 0; i < 96; i++) {                                 // więcej punktów = więcej, mniejszych faset
        const y = r() * 2 - 1;                                    // -1 spód … 1 góra
        const a = r() * Math.PI * 2;
        // przekrój: szeroki w 1/3 wysokości, zwęża się ku górze, spód ścięty
        const w = y > -0.3 ? 1 - Math.pow((y + 0.3) / 1.3, 1.4) * 0.85 : 1 - Math.pow((-0.3 - y) / 0.7, 2) * 0.45;
        const rad = 3.1 * w * (0.86 + r() * 0.18);                 // mniejszy rozrzut – więcej punktów trafia na powierzchnię (drobny szlif)
        pts.push(new THREE.Vector3(Math.cos(a) * rad * 1.08, y * 5.6, Math.sin(a) * rad * 0.86));
    }
    pts.push(new THREE.Vector3(0.7, 6.6, -0.3));                   // szpic, lekko przekrzywiony
    pts.push(new THREE.Vector3(0.2, 5.2, 1.3), new THREE.Vector3(-0.9, 5.4, -0.6));
    pts.push(new THREE.Vector3(-0.4, -5.2, 0.5), new THREE.Vector3(1.0, -4.9, -0.8)); // odłamany spód
    const g = new ConvexGeometry(pts);
    g.computeVertexNormals();
    // UV z rzutu planarnego wg dominującej osi normalnej – faktura leży równo na każdej ścianie
    const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) {
        const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        const [u, v] = nx > ny && nx > nz ? [z, y] : ny > nz ? [x, z] : [x, y];
        uv.set([u * 0.12 + 0.5, v * 0.12 + 0.5], i * 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
}

/* faktura pęknięć: rozgałęzione, cienkie rysy (jasne) na szarym tle – do zmatowienia i wypukłości ścian
   oraz (jako kanał alfa) do świecących pęknięć we wnętrzu */
function crackTexture(seed = 3) {
    let s = seed >>> 0;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const N = 512, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d');
    g.fillStyle = '#5a5a5a';
    g.fillRect(0, 0, N, N);
    // mgiełka zmrożenia
    for (let i = 0; i < 2600; i++) {
        g.fillStyle = `rgba(255,255,255,${r() * 0.06})`;
        const w = 2 + r() * 14;
        g.fillRect(r() * N, r() * N, w, w * 0.4);
    }
    // rysy: łamane linie z odgałęzieniami
    const crack = (x, y, a, len, w, depth) => {
        g.lineWidth = w;
        g.strokeStyle = `rgba(255,255,255,${0.35 + r() * 0.5})`;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < len; k++) {
            a += (r() - 0.5) * 0.7;
            x += Math.cos(a) * 9; y += Math.sin(a) * 9;
            g.lineTo(x, y);
            if (depth < 2 && r() < 0.08) { g.stroke(); crack(x, y, a + (r() - 0.5) * 2, len * 0.5, w * 0.6, depth + 1); g.beginPath(); g.moveTo(x, y); g.lineWidth = w; }
        }
        g.stroke();
    };
    for (let i = 0; i < 14; i++) crack(r() * N, r() * N, r() * 6.28, 18 + r() * 30, 0.6 + r() * 1.6, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/* ciemne studio do odbić: czarne tło + kilka wąskich pasów światła (softboksy) –
   gładka czarna bryła odbija głównie czerń, a pasy dają ostre refleksy jak na obsydianie */
function darkStudioEnv(renderer) {
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0x000000);
    const strip = (w, h, x, y, z, ry, rz, k) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
        m.position.set(x, y, z); m.rotation.set(0, ry, rz); m.lookAt(0, 0, 0);
        sc.add(m);
    };
    // pasy dookoła (różne kąty), żeby każda ściana bryły przy obrocie łapała choć jeden refleks
    const strips = [];
    // pierścień pionowych pasów dookoła + kilka poziomych nad i pod bryłą
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.3;
        strips.push([1.2 + (i % 3) * 0.6, 10, Math.cos(a) * 9, (i % 2 ? 2 : -1), Math.sin(a) * 9, i === 0 ? 4 : 0.6 + (i % 3) * 0.2]);
    }
    strips.push([12, 1.2, 0, 10, 0, 1.4], [12, 1.0, 2, -10, -2, 0.4], [8, 0.8, -6, 6, 6, 1.0]);
    for (const [w, h, x, y, z, k] of strips) strip(w, h, x, y, z, 0, 0, k);
    // ledwie jasna kopuła – kontur bryły nie ginie w czerni
    const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.025, 0.025, 0.03), side: THREE.BackSide }));
    sc.add(dome);
    const warm = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.12, 0.05), side: THREE.DoubleSide }));
    warm.position.set(-3, -6, 4); warm.lookAt(0, 0, 0); sc.add(warm); // czerwony odblask lasera od dołu
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(sc, 0.02).texture;
    pm.dispose();
    return tex;
}

/* muszlowy przełam (charakterystyczny dla obsydianu): koncentryczne łuki na odłamanych ścianach */
function conchoidalTexture() {
    const N = 512, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
    for (let k = 0; k < 7; k++) {
        const cx = Math.random() * N, cy = Math.random() * N, R = 80 + Math.random() * 200;
        for (let r = 8; r < R; r += 6 + Math.random() * 10) {
            g.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${0.15 + Math.random() * 0.25})`;
            g.lineWidth = 1 + Math.random() * 3;
            g.beginPath(); g.arc(cx, cy, r, Math.random() * 6.28, Math.random() * 6.28 + 2.2); g.stroke();
        }
    }
    // rozmycie – z ostrych kresek robi się łagodne falowanie powierzchni
    const blur = document.createElement('canvas');
    blur.width = blur.height = N;
    const b = blur.getContext('2d');
    b.filter = 'blur(6px)';
    b.drawImage(cv, 0, 0);
    const t = new THREE.CanvasTexture(blur);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/* wspólny materiał obsydianu (kryształ w sekcji 5, gwiazda w sekcji 2) */
let studioCache = null;
export function obsidianMaterial(renderer, envMap = null) {
    if (renderer && !studioCache) studioCache = darkStudioEnv(renderer);
    // obsydian: czarny jak smoła, gładki jak szkło – ostre odbicia ciemnego studia (darkStudioEnv),
    // muszlowy przełam na dolnej części (bump), szkliwo z mocnym odbiciem pod kątem (clearcoat)
    const studio = studioCache || envMap;
    const conch = conchoidalTexture();
    const mat = new THREE.MeshPhysicalMaterial({
        color: 0x000000,
        metalness: 0,
        roughness: 0.0,
        bumpMap: conch,
        bumpScale: 0.06,
        clearcoat: 1,
        clearcoatRoughness: 0.0,
        specularIntensity: 1,
        ior: 1.5,
        flatShading: true,
        sheen: 0.45,
        sheenRoughness: 0.4,
        sheenColor: new THREE.Color(0x6a6e78),   // chłodny połysk na krawędziach pod kątem
        envMap: studio,
        envMapIntensity: 1.3,
    });
    return mat;
}

/* szron na bryle: drobne igły lodu wyrastające ze ścian, gęściej u dołu i przy krawędziach
   (tam, gdzie osiada wilgoć), jaśniejsze czubki – ten sam charakter co szron na wyspach */
function frostOn(geo, count = 1600) {
    const pos = geo.attributes.position;
    const tris = pos.count / 3;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const areas = [];
    let total = 0;
    for (let t = 0; t < tris; t++) {
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
        const cy = (a.y + b.y + c.y) / 3;
        // waga: pole ściany × większa szansa u dołu bryły
        const w = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() * 0.5 * (cy < 0 ? 1.8 : 0.6);
        total += w; areas.push(total);
    }
    const needle = new THREE.ConeGeometry(0.03, 1, 3, 1, true);
    needle.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.35, metalness: 0, emissive: 0x1a1c20 });
    const inst = new THREE.InstancedMesh(needle, mat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), jit = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
        const r = Math.random() * total;
        let t = areas.findIndex((x) => x >= r);
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
        let u = Math.random(), v = Math.random();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        p.copy(a).addScaledVector(new THREE.Vector3().subVectors(b, a), u).addScaledVector(new THREE.Vector3().subVectors(c, a), v);
        n.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
        jit.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.9);
        q.setFromUnitVectors(up, n.clone().add(jit).normalize());
        const h = 0.08 + Math.pow(Math.random(), 2.2) * 0.45;
        s.set(0.6 + Math.random() * 0.8, h, 1);
        m.compose(p, q, s);
        inst.setMatrixAt(i, m);
    }
    return inst;
}

/* szron jako warstwa powierzchni: krystaliczny wzór (rozgałęzione igiełki lodu) rzutowany z trzech
   osi; gęstszy u dołu bryły. Gdzie jest szron – matowo i jaśniej, gdzie nie ma – czarne lustro. */
function frostPattern() {
    const N = 512, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    g.lineCap = 'round';
    const branch = (x, y, a, len, w, d) => {
        const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        g.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
        g.lineWidth = w;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        if (d < 3) for (let k = 0; k < 3; k++) {
            const t = 0.3 + Math.random() * 0.6;
            branch(x + (x2 - x) * t, y + (y2 - y) * t, a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.5), len * 0.45, w * 0.7, d + 1);
        }
    };
    for (let i = 0; i < 70; i++) branch(Math.random() * N, Math.random() * N, Math.random() * 6.28, 20 + Math.random() * 50, 1.4, 0);
    // drobny "cukier" lodu
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`; g.fillRect(Math.random() * N, Math.random() * N, 1, 1); }
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

function frostedObsidian(base) {
    const mat = base.clone();
    const tex = frostPattern();
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.tFrost = { value: tex };
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFP;\nvarying vec3 vFN;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position;\nvFN = normal;');
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D tFrost;
varying vec3 vFP;
varying vec3 vFN;
float gFrost = 0.0;`)
            .replace('#include <map_fragment>', `#include <map_fragment>
    vec3 bw = pow(abs(normalize(vFN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
    vec3 p = vFP * 0.22;
    float f = texture2D(tFrost, p.yz).r * bw.x + texture2D(tFrost, p.xz).r * bw.y + texture2D(tFrost, p.xy).r * bw.z;
    float f2 = texture2D(tFrost, p.zy * 2.3 + 0.37).r * bw.x + texture2D(tFrost, p.zx * 2.3 + 0.37).r * bw.y + texture2D(tFrost, p.yx * 2.3 + 0.37).r * bw.z;
    float zone = smoothstep(2.5, -4.5, vFP.y);              // u dołu bryły więcej szronu
    gFrost = clamp((f * 0.7 + f2 * 0.5) * (0.25 + zone * 1.1), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.64, 0.68), gFrost);`)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor, 0.6, gFrost);`)
            .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
    material.clearcoat *= 1.0 - gFrost * 0.9;`);
    };
    mat.customProgramCacheKey = () => 'frosted-obsidian';
    return mat;
}

/* displacement bryły z zachowaniem ostrych krawędzi:
   - bryła dzielona na ściany (grupy współpłaszczyznowych trójkątów),
   - każda ściana osobno zagęszczona i przesunięta szumem wzdłuż swojej normalnej,
   - przesunięcie maleje do zera przy krawędziach ściany – krawędzie zostają proste i ostre,
   - ściany łączone bez scalania wierzchołków między nimi – załamanie na krawędzi zostaje ostre. */
function displaceCrystal(geo) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const P = src.attributes.position;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    // 1) grupy trójkątów o tej samej normalnej = ściany bryły
    const faces = [];
    for (let t = 0; t < P.count / 3; t++) {
        A.fromBufferAttribute(P, t * 3); B.fromBufferAttribute(P, t * 3 + 1); C.fromBufferAttribute(P, t * 3 + 2);
        N.subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
        let f = faces.find((x) => x.n.dot(N) > 0.9995 && Math.abs(x.n.dot(A) - x.d) < 1e-3);
        if (!f) { f = { n: N.clone(), d: N.dot(A), tris: [] }; faces.push(f); }
        f.tris.push([A.clone(), B.clone(), C.clone()]);
    }
    const parts = [];
    const v = new THREE.Vector3(), q = new THREE.Vector3();
    faces.forEach((f, fi) => {
        // krawędzie obrysu ściany = krawędzie trójkątów, które występują tylko raz
        const key = (p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
        const count = new Map();
        for (const tri of f.tris) for (let k = 0; k < 3; k++) {
            const p0 = tri[k], p1 = tri[(k + 1) % 3];
            const id = [key(p0), key(p1)].sort().join('|');
            const e = count.get(id) || { n: 0, a: p0, b: p1 };
            e.n++; count.set(id, e);
        }
        const outline = [...count.values()].filter((e) => e.n === 1);
        // ściana jako osobna siatka, zagęszczona
        const pos = new Float32Array(f.tris.length * 9);
        f.tris.forEach((tri, i) => tri.forEach((p, k) => pos.set([p.x, p.y, p.z], i * 9 + k * 3)));
        let g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g = new TessellateModifier(0.22, 8).modify(g);
        g.deleteAttribute('normal'); g.deleteAttribute('uv');
        g = mergeVertices(g, 1e-4);
        const gp = g.attributes.position;
        const seg = new THREE.Line3(), cp = new THREE.Vector3();
        for (let i = 0; i < gp.count; i++) {
            v.fromBufferAttribute(gp, i);
            // odległość od obrysu ściany → maska (0 na krawędzi, 1 w środku)
            let dmin = Infinity;
            for (const e of outline) { seg.set(e.a, e.b); seg.closestPointToPoint(v, true, cp); dmin = Math.min(dmin, cp.distanceTo(v)); }
            const mask = THREE.MathUtils.smoothstep(dmin, 0.0, 0.9);
            q.copy(v).multiplyScalar(0.35);
            const big = fbm(q, 11 + fi, 3, 0.7) * 0.22;
            const conch = Math.sin(v.length() * 3.2 + fbm(q, 23, 2, 1.2) * 4.0) * 0.05;
            const fine = fbm(q, 41, 3, 5.0) * 0.015;
            v.addScaledVector(f.n, (big + conch + fine) * mask);
            gp.setXYZ(i, v.x, v.y, v.z);
        }
        g.computeVertexNormals();
        parts.push(g);
    });
    return mergeGeometries(parts);
}

/* celowy brokat: powierzchnia podzielona na mikroskopijne komórki (w przestrzeni bryły), każda z lekko
   innym nachyleniem normalnej – odbija światło pod innym kątem i iskrzy przy obrocie.
   Warstwa lakieru (clearcoat) zostaje gładka, więc iskry są "pod szkłem". density = komórek na jednostkę. */
function glitter(base, { density = 34, tilt = 0.42, amount = 1 } = {}) {
    const mat = base.clone();
    mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vGP;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGP = position;');
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vGP;')
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    {
        vec3 cell = floor(vGP * ${density.toFixed(1)});
        vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453) * 2.0 - 1.0;
        // tylko część komórek iskrzy (amount) – reszta zostaje gładkim lustrem
        float on = step(1.0 - ${amount.toFixed(2)}, fract(h.x * 7.13 + h.y * 3.71 + 0.5));
        normal = normalize(normal + h * ${tilt.toFixed(2)} * on);
    }`);
    };
    mat.customProgramCacheKey = () => 'glitter-' + density + '-' + tilt + '-' + amount;
    return mat;
}

export function createCrystal({ envMap = null, renderer = null } = {}) {
    const group = new THREE.Group();
    const spinner = new THREE.Group();
    group.add(spinner);
    const mat = obsidianMaterial(renderer, envMap);
    const geo = gemGeometry(); // czyste fasety (displacement dawał plamy w odbiciach)
    const mesh = new THREE.Mesh(geo, glitter(mat, { density: 26, tilt: 0.5, amount: 0.22 })); // rzadkie, drobne iskry
    mesh.rotation.z = 0.16;
    spinner.add(mesh);

    // żar uwięziony w środku + czerwień od dołu i chłodny odblask z góry (połysk na fasetach)
    const core = new THREE.PointLight(0xff2a1a, 60, 12, 2);
    const red = new THREE.PointLight(0xff2a1a, 60, 30, 2);
    red.position.set(-4, -6, 5);
    const cold = new THREE.PointLight(0xdfe6ff, 0, 30, 2);
    cold.position.set(5, 8, 7);
    spinner.add(core);
    core.position.set(3.5, 0, 3.5); // poza bryłą – czerwony odblask na fasetach
    group.add(red, cold);

    return {
        group,
        spinner,
        update(rot, t) {
            spinner.rotation.y = rot;
            mesh.position.y = Math.sin(t * 0.5) * 0.3;
            core.intensity = 55 + Math.sin(t * 1.3) * 15; // żar lekko pulsuje
        },
    };
}
