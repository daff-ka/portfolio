/* Skalne wyspy zawieszone w ciemności (v4) – podłoże sekcji.
   Każda wyspa: płaski szczyt z poszarpaną krawędzią, kanciaste boki zwężające się w dół
   jak oderwany kawałek dna, wokół unoszące się odłamki skał. Opcjonalnie trawa na szczycie.
   Kształt jest losowy, ale powtarzalny (seed). */

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/* gładki "szum" kąta: suma kilku fal – wystarcza na poszarpaną krawędź */
function wave(a, s) {
    return Math.sin(a * 3 + s) * 0.5 + Math.sin(a * 7 + s * 2.3) * 0.25 + Math.sin(a * 13 + s * 4.1) * 0.12 + Math.sin(a * 23 + s * 1.7) * 0.06;
}


/* faktura kamienia: szum wartości w kilku skalach (płótno 256 px), używana jako kolor i wypukłość */
let stoneTex = null;
function stoneTexture() {
    if (stoneTex) return stoneTex;
    const N = 256, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
    const r = rng(42);
    const grid = (g) => Array.from({ length: g * g }, () => r());
    const layers = [[8, 0.5], [16, 0.25], [32, 0.14], [64, 0.07], [128, 0.04]].map(([g, w]) => ({ g, w, v: grid(g) }));
    const sample = (L, x, y) => {
        const gx = (x / N) * L.g, gy = (y / N) * L.g;
        const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
        const at = (i, j) => L.v[((j % L.g) + L.g) % L.g * L.g + ((i % L.g) + L.g) % L.g];
        const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
        return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let v = 0;
        for (const L of layers) v += sample(L, x, y) * L.w;
        v = Math.min(1, Math.max(0, (v - 0.5) * 1.6 + 0.5 + (r() - 0.5) * 0.08)); // drobne ziarno
        const i = (y * N + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255;
        img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    stoneTex = new THREE.CanvasTexture(cv);
    stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
    return stoneTex;
}


/* materiał kamienia z fakturą rzutowaną z trzech osi (triplanar) – mieszanka zależna od normalnej,
   więc wzór leży równo na całej bryle, bez szwu i bez "krzyża" na biegunach kuli */
function triplanarStone(color, tex, { vertexColors = false, scale = 1.3 } = {}) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, vertexColors });
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.tStone = { value: tex };
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vOP;\nvarying vec3 vON;\nvarying vec3 vOff;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
vOP = position;
vON = normal;
#ifdef USE_INSTANCING
vOff = instanceMatrix[3].xyz; // każdy kamień czyta fakturę z innego miejsca wzoru
#else
vOff = vec3(0.0);
#endif`);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
uniform sampler2D tStone;
varying vec3 vOP;
varying vec3 vON;
varying vec3 vOff;
float triTex(vec3 p, vec3 bw) {
    return texture2D(tStone, p.yz).r * bw.x + texture2D(tStone, p.xz).r * bw.y + texture2D(tStone, p.xy).r * bw.z;
}`)
            .replace('#include <map_fragment>', `
    vec3 bw = pow(abs(normalize(vON)), vec3(4.0));
    bw /= (bw.x + bw.y + bw.z);
    float k = ${scale.toFixed(3)};
    vec3 o = vOff * 0.731;
    // trzy skale naraz (plamy, faktura, ziarno), każda przesunięta inaczej – nie widać powtarzania kafelka
    float t1 = triTex(vOP * k + o, bw);
    float t2 = triTex(vOP * k * 0.29 + o * 0.41 + 17.3, bw);
    float t3 = triTex(vOP * k * 3.1 - o * 1.7 + 5.1, bw);
    float tx = t1 * 0.45 + t2 * 0.4 + t3 * 0.15;
    diffuseColor.rgb *= 0.35 + tx * 1.05;`);
    };
    return mat;
}

/* asteroida / głaz – dwa rodzaje:
   'crater'  – ciemna, obła bryła z kraterami i dziurawą powierzchnią,
   'shard'   – jasny, kanciasty odłamek z płaskimi ścianami przełomu.
   Kształt: kula zniekształcona kilkoma falami 3D o losowych kierunkach (nieregularny obrys),
   potem kratery (wgłębienia z lekkim wałem) albo cięcia płaszczyznami (płaskie ściany),
   na końcu drobna chropowatość. Wierzchołki scalone – gładkie cieniowanie bez trójkątów. */
/* szum wartości 3D (hash + płynna interpolacja) i fBm – nieregularny jak skała, bez powtarzalnych fal */
function noise3(x, y, z, seed) {
    const h = (i, j, k) => {
        let n = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 1442695041) | 0;
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1;
    };
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    const l = (a, b, t) => a + (b - a) * t;
    return l(
        l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
        l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
        w);
}
function fbm(p, seed, oct, freq) {
    let s = 0, a = 1, f = freq, norm = 0;
    for (let i = 0; i < oct; i++) {
        s += noise3(p.x * f, p.y * f, p.z * f, seed + i * 31) * a;
        norm += a; a *= 0.5; f *= 2.1;
    }
    return s / norm;
}
/* "grzbiety": 1 − |szum| daje ostre krawędzie i rysy, jak pęknięcia skały */
function ridged(p, seed, oct, freq) {
    let s = 0, a = 1, f = freq, norm = 0;
    for (let i = 0; i < oct; i++) {
        const n = 1 - Math.abs(noise3(p.x * f, p.y * f, p.z * f, seed + 97 + i * 53));
        s += n * n * a;
        norm += a; a *= 0.5; f *= 2.2;
    }
    return s / norm;
}

/* asteroida / głaz – dwa rodzaje:
   'crater' – ciemna, obła bryła z głębokimi kraterami i dziurawą powierzchnią,
   'shard'  – jasny, kanciasty odłamek z płaskimi, ale chropowatymi ścianami przełomu.
   Kształt: kula przemieszczona szumem w kilku skalach (garby, nierówności, grzbiety i rysy),
   potem kratery albo cięcia płaszczyznami, na końcu drobna chropowatość wzdłuż normalnej. */
function boulderGeometry(seed, type = 'crater') {
    const r = rng(seed * 7919 + 13);
    let g = new THREE.IcosahedronGeometry(1, 6);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g);
    const p = g.attributes.position, v = new THREE.Vector3(), dir = new THREE.Vector3();
    const rndDir = () => new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
    const craters = type === 'crater' ? Array.from({ length: 5 + Math.floor(r() * 6) }, () => [rndDir(), 0.14 + r() * 0.34, 0.1 + r() * 0.16]) : [];
    const cuts = type === 'shard' ? Array.from({ length: 3 + Math.floor(r() * 3) }, () => [rndDir(), 0.4 + r() * 0.35]) : [];
    const stretch = new THREE.Vector3(0.75 + r() * 0.55, 0.7 + r() * 0.5, 0.75 + r() * 0.55);
    const sd = Math.floor(seed * 13) + 1;
    for (let i = 0; i < p.count; i++) {
        dir.fromBufferAttribute(p, i);
        // duże garby + średnie nierówności + ostre grzbiety
        let k = 1
            + fbm(dir, sd, 3, 0.9) * 0.34
            + fbm(dir, sd + 7, 4, 2.6) * 0.12
            + (ridged(dir, sd, 3, 3.2) - 0.45) * (type === 'shard' ? 0.14 : 0.09);
        for (const [c, rad, depth] of craters) {
            const t = Math.acos(Math.min(1, dir.dot(c))) / rad;
            if (t < 1) k -= depth * (1 - t * t);                     // misa krateru
            else if (t < 1.4) k += depth * 0.45 * (1 - (t - 1) / 0.4); // wał wokół
        }
        v.copy(dir).multiplyScalar(k).multiply(stretch);
        for (const [n, c] of cuts) {
            const dd = v.dot(n);
            if (dd > c) v.addScaledVector(n, -(dd - c) * 0.95);
        }
        // drobna chropowatość (także na płaskich ścianach odłamków)
        v.addScaledVector(dir, fbm(dir, sd + 19, 3, 9) * 0.035 + (ridged(dir, sd + 3, 2, 12) - 0.45) * 0.025);
        p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
}

/* włókno: bardzo cienki pasek, wygięty w łuk; nie zwęża się do zera – na końcu zostaje
   odrobina szerokości na świecącą końcówkę */
function bladeGeometry() {
    const seg = 6, w = 0.032, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
        const t = i / seg, half = w * (1 - t * 0.55) * 0.5, bend = t * t * 0.06;
        pos.push(-half, t, bend, half, t, bend);
        if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/* profil szczytu wyspy: rh = 0 (środek) … 1 (brzeg) → wysokość.
   Płasko prawie do brzegu (82%), potem krótkie, miękkie zaokrąglenie – płyta, nie kopuła. */
function topY(rh, height) {
    const f = Math.max(0, rh - 0.82) / 0.18;
    return -(1 - Math.cos(f * Math.PI / 2)) * height * 0.07;
}

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _ro = new THREE.Vector3(), _rd = new THREE.Vector3();
const _p = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _qI = new THREE.Quaternion();
const grassTime = { value: 0 }; // wspólny czas wiatru dla trawy na wszystkich wyspach
// podmuch od kursora: promień spod kursora w przestrzeni świata i siła (wygasa, gdy kursor stoi)
const grassRayO = { value: new THREE.Vector3(0, 1e4, 0) }, grassRayD = { value: new THREE.Vector3(0, 1, 0) }, grassGust = { value: 0 };

export function createIsland({
    radius = 14, height = 10, seed = 1,
    top = 0x1b1613, side = 0x0b0908,
    grass = 0, grassColor = 0x10301a, grassClear = 0, debris = 60, stone = 0x5f584f, grassHeight = 1,
    accent = false,   // kolor końcówek za projektem (fala), zarodniki i poświata pod ekranem – wyspa z pracami
    crystals = 0, crystalScale = 1, envMap = null,
} = {}) {
    const r = rng(seed);
    const group = new THREE.Group();

    /* ---------- bryła wyspy: jedna gładka bryła (zdeformowana kula) ----------
       Górna półkula spłaszczona w płaski szczyt, który miękko opada na brzegu;
       dolna wyciągnięta w nieregularny, skalisty spód. Bez osobnych ścian = bez ostrych krawędzi. */
    let geo = new THREE.IcosahedronGeometry(1, 6);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo = mergeVertices(geo);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTop = new THREE.Color(top), cSide = new THREE.Color(side), c = new THREE.Color();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const a = Math.atan2(v.z, v.x);
        const rh = Math.hypot(v.x, v.z);
        const edge = 1 + 0.14 * wave(a, seed);          // nieregularny obrys
        let y, rr;
        if (v.y >= 0) {
            // szczyt: płaski w środku, łagodne zaokrąglenie ku brzegowi
            y = topY(rh, height) + Math.sin(v.x * 9 + seed) * Math.sin(v.z * 8 - seed) * 0.06 * rh;
            rr = rh * radius * edge;
        } else {
            // spód: głęboki, zwężający się, z nieregularnościami skały
            const d = -v.y;
            const rough = 1 + 0.16 * wave(a * 1.7 + d * 3, seed * 3) + 0.08 * Math.sin(d * 11 + a * 5 + seed);
            y = topY(1, height) - d * height * 1.25 * (1 + 0.1 * wave(a * 2.3, seed + 1));
            rr = rh * radius * edge * rough;
        }
        pos.setXYZ(i, Math.cos(a) * rr, y, Math.sin(a) * rr);
        const t = v.y >= 0 ? 1 : Math.max(0, 1 + v.y * 2.5);
        c.copy(cSide).lerp(cTop, Math.pow(t, 3)).multiplyScalar(0.85 + r() * 0.3);
        colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = triplanarStone(0xffffff, stoneTexture(), { vertexColors: true, scale: 0.22 });
    // wysokość szczytu w danej odległości od środka (do sadzenia trawy i kamieni na powierzchni)
    const surface = (d) => topY(Math.min(1, d / radius), height);
    const rock = new THREE.Mesh(geo, mat);
    rock.receiveShadow = true;
    group.add(rock);

    /* ---------- głazy i kamienie: na szczycie (wpół zagłębione), przy krawędzi i unoszące się ---------- */
    const debrisGroup = new THREE.Group();
    const floaters = []; // unoszące się kamienie – reagują na kursor (fizyka w update)
    if (debris > 0) {
        const tex2 = stoneTexture();
        const matDark = triplanarStone(stone, tex2, { scale: 2.2 });                       // kratery
        const matLight = triplanarStone(new THREE.Color(stone).multiplyScalar(1.6), tex2, { scale: 1.6 }); // jasne odłamki
        const VARIANTS = 10; // więcej kształtów – te same bryły nie wracają co chwilę
        const per = Math.ceil(debris / VARIANTS);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
        for (let vi = 0; vi < VARIANTS; vi++) {
            const shard = vi % 2 === 1;
            const inst = new THREE.InstancedMesh(boulderGeometry(seed * 10 + vi + 1, shard ? 'shard' : 'crater'), shard ? matLight : matDark, per);
            for (let i = 0; i < per; i++) {
                const a = r() * Math.PI * 2;
                const kind = r();
                let d, y, size;
                if (kind < 0.45) {            // kamienie na szczycie, częściowo w ziemi
                    d = radius * (grassClear / radius + (1 - grassClear / radius) * Math.sqrt(r())) * 0.92;
                    size = 0.12 + Math.pow(r(), 3) * 1.1;
                    y = surface(d) - size * 0.25;
                } else if (kind < 0.72) {     // większe głazy na krawędzi
                    d = radius * (0.85 + r() * 0.25);
                    size = 0.5 + r() * 1.3;
                    y = surface(d) - size * 0.3 - r() * 1.2;
                } else {                      // pojedyncze, unoszące się obok wyspy
                    d = radius * (1.05 + r() * 0.9);
                    size = 0.25 + r() * 0.9;
                    y = -height * r() * 0.8 + 2.5 * r();
                }
                p.set(Math.cos(a) * d, y, Math.sin(a) * d);
                sc.set(size * (0.8 + r() * 0.5), size * (0.7 + r() * 0.5), size * (0.8 + r() * 0.5));
                // głazy na wyspie leżą na powierzchni: spłaszczony spód (−0,35 promienia × 0,72) dotyka
                // ziemi i jest wgłębiony tylko odrobinę – nie toną w skale
                if (kind < 0.72) p.y = surface(d) + sc.y * 0.25 * 0.72 * 1.4 - sc.y * 0.04;
                q.setFromEuler(e.set((r() - 0.5) * 0.6, r() * 6, (r() - 0.5) * 0.6));
                m.compose(p, q, sc);
                inst.setMatrixAt(i, m);
                floaters.push({
                    grounded: kind < 0.72, // leżące na wyspie: podskok + przesunięcie po powierzchni
                    inst, i, base: p.clone(), q: q.clone(), s: sc.clone(),
                    off: new THREE.Vector3(), vel: new THREE.Vector3(),
                    spin: new THREE.Vector3(), rot: new THREE.Quaternion(),
                    mass: 0.6 + sc.x * sc.y * sc.z, // większe są cięższe – uciekają wolniej
                    bob: r() * 6.28,
                });
            }
            inst.castShadow = true;
            inst.receiveShadow = true;
            // kamienie przesuwa fizyka – zasięg liczony z pozycji startowych byłby nieaktualny,
            // więc nie pomijamy ich poza kadrem (inaczej potrafią zniknąć przy przewijaniu)
            inst.frustumCulled = false;
            debrisGroup.add(inst);
        }
    }
    group.add(debrisGroup);

    /* ---------- trawa: gęsta, cienka, puszysta ----------
       Ciemna u nasady, rozświetlona ciepłym pomarańczem przy końcach (jak pod światło lasera),
       faluje na wietrze (w shaderze, osobno dla każdego źdźbła). Środek wyspy zostaje wolny. */
    /* akcent (wyspa z pracami): kolor bieżącego projektu rozchodzi się falą od środka wyspy
       (uWave = promień czoła fali), poświata pod ekranem i zarodniki w tym samym kolorze */
    const acc = {
        uAccentOn: { value: accent ? 1 : 0 },
        uAccA: { value: new THREE.Color(0xdfe8ff) },
        uAccB: { value: new THREE.Color(0xdfe8ff) },
        uWave: { value: 1e3 },
        uGlowR: { value: radius * 0.45 },
    };
    if (grass > 0) {
        const bMat = new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            uniforms: {
                uTime: grassTime,
                uRayO: grassRayO, uRayD: grassRayD, uGust: grassGust,
                ...acc,
                // włókna (kosmiczne, jak światłowody / bioluminescencja): prawie czarne łodygi,
                // świecące końcówki – zimna biel, co któraś czerwień lasera
                uRoot: { value: new THREE.Color(0x050507) },
                uMid: { value: new THREE.Color(0x1a1c22) },
                uTip: { value: new THREE.Color(0xdfe8ff) },
                uRed: { value: new THREE.Color(0xff3a26) },
            },
            vertexShader: `
                uniform float uTime, uGust;
                uniform vec3 uRayO, uRayD;
                varying float vH;
                varying float vSeed;
                varying float vNear;
                varying vec2 vRoot;
                void main() {
                    vH = position.y;                                   // 0 = nasada, 1 = czubek
                    vRoot = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;  // położenie na wyspie (środek = 0)
                    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
                    vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
                    vSeed = fract(sin(dot(base.xz, vec2(12.9898, 78.233))) * 43758.5453);
                    // nieważkość: wolne, szerokie kołysanie (fala przez wyspę + własny rytm włókna)
                    float bend = vH * vH;
                    float gust = sin(uTime * 0.35 + base.x * 0.25 + base.z * 0.18) * 0.5 + 0.5;
                    wp.x += bend * (0.06 + gust * 0.08) * sin(uTime * 0.55 + vSeed * 6.28);
                    wp.z += bend * (0.05 + gust * 0.07) * cos(uTime * 0.45 + vSeed * 4.0);
                    // podmuch od kursora: źdźbła odchylają się od promienia spod kursora, czubki najmocniej
                    vec3 w = base - uRayO;
                    vec3 perp = w - uRayD * dot(w, uRayD);
                    float d = length(perp);
                    float near = exp(-d * d / 3.5) * uGust;
                    vec3 away = perp / max(d, 1e-3);
                    away.y = 0.0;
                    wp.xyz += normalize(away + vec3(1e-4)) * bend * near * (0.25 + 0.05 * sin(uTime * 9.0 + vSeed * 20.0));
                    wp.y -= bend * near * 0.15;                          // przygięcie w dół
                    vNear = near;
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }`,
            fragmentShader: `
                uniform vec3 uRoot, uMid, uTip, uRed, uAccA, uAccB;
                uniform float uTime, uAccentOn, uWave, uGlowR;
                varying float vH;
                varying float vSeed;
                varying float vNear;
                varying vec2 vRoot;
                void main() {
                    // łodyga: prawie niewidoczna, lekko jaśnieje ku końcowi
                    vec3 c = mix(uRoot, uMid, smoothstep(0.0, 0.8, vH));
                    if (uAccentOn > 0.5) {
                        float r = length(vRoot);
                        vec3 acc = mix(uAccB, uAccA, smoothstep(uWave - 1.0, uWave + 0.4, r));
                        // poświata pod ekranem: włókna przy środku wyspy oświetlone kolorem projektu
                        float glow = exp(-r * r / (uGlowR * uGlowR));
                        c += acc * glow * (0.15 + 0.55 * vH) * 0.6;
                        // błysk na czole fali przy zmianie projektu
                        c += acc * exp(-(r - uWave) * (r - uWave) * 1.5) * vH * 0.8;
                    }
                    // końce włókien lekko jaśnieją; właściwe światło dają punkty-końcówki (warstwa niżej)
                    c += uTip * smoothstep(0.6, 1.0, vH) * (0.08 + vNear * 0.25);
                    gl_FragColor = vec4(c, 1.0);
                    #include <colorspace_fragment>
                }`,
        });
        const blades = new THREE.InstancedMesh(bladeGeometry(), bMat, grass);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
        const clumps = Array.from({ length: 40 }, () => {
            const a = r() * Math.PI * 2;
            const d = grassClear + Math.sqrt(r()) * (radius * 0.88 - grassClear);
            return [Math.cos(a) * d, Math.sin(a) * d, 0.6 + r() * 0.9];
        });
        for (let i = 0; i < grass; i++) {
            const [cx, cz, big] = clumps[i % clumps.length];
            const a = r() * Math.PI * 2, d = Math.pow(r(), 0.55) * radius * 0.22 * big;
            p.set(cx + Math.cos(a) * d, 0, cz + Math.sin(a) * d);
            p.y = surface(Math.hypot(p.x, p.z)) - 0.03;
            const h = (0.6 + Math.pow(r(), 1.3) * 1.9) * big * grassHeight; // włókna: różnej długości
            sc.set(0.5 + r() * 0.5, h, 1);
            q.setFromEuler(e.set((r() - 0.5) * 1.1, r() * 6.283, (r() - 0.5) * 1.1)); // rozchylone jak kryształki
            m.compose(p, q, sc);
            blades.setMatrixAt(i, m);
        }
        blades.frustumCulled = false;
        group.add(blades);

        /* świecące końcówki: co trzecie włókno ma na czubku miękki punkt światła (kilka pikseli,
           sumowany addytywnie), który pulsuje we własnym rytmie i kołysze się razem z włóknem
           (ten sam ruch co w shaderze włókien, liczony dla czubka). Kursor je rozjaśnia. */
        const tips = [], roots = [], tipSeed = [];
        const tm = new THREE.Matrix4(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
        for (let i = 0; i < grass; i += 3) {
            blades.getMatrixAt(i, tm);
            tm.decompose(tp, tq, ts);
            const tip = new THREE.Vector3(0, ts.y, 0.06).applyQuaternion(tq).add(tp);
            tips.push(tip.x, tip.y, tip.z);
            roots.push(tp.x, tp.y, tp.z);
            tipSeed.push(r());
        }
        const tg = new THREE.BufferGeometry();
        tg.setAttribute('position', new THREE.Float32BufferAttribute(tips, 3));
        tg.setAttribute('aRoot', new THREE.Float32BufferAttribute(roots, 3));
        tg.setAttribute('aSeed', new THREE.Float32BufferAttribute(tipSeed, 1));
        const tMat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
            blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
            blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,   // alfa sceny bez zmian
            uniforms: {
                uTime: grassTime, uRayO: grassRayO, uRayD: grassRayD, uGust: grassGust,
                ...acc,
                uPR: { value: Math.min(window.devicePixelRatio || 1, 2) },
                uCold: { value: new THREE.Color(0xdfe8ff) },
                uRed: { value: new THREE.Color(0xff3a26) },
            },
            vertexShader: `
                attribute vec3 aRoot;
                attribute float aSeed;
                uniform float uTime, uGust, uPR;
                uniform vec3 uRayO, uRayD;
                varying float vTw;
                varying float vSeed;
                varying float vNear;
                varying float vR;
                void main() {
                    vR = length(aRoot.xz);
                    vec3 base = (modelMatrix * vec4(aRoot, 1.0)).xyz;
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    float seed = fract(sin(dot(base.xz, vec2(12.9898, 78.233))) * 43758.5453);
                    // ten sam ruch co czubek włókna (bend = 1)
                    float gust = sin(uTime * 0.35 + base.x * 0.25 + base.z * 0.18) * 0.5 + 0.5;
                    wp.x += (0.06 + gust * 0.08) * sin(uTime * 0.55 + seed * 6.28);
                    wp.z += (0.05 + gust * 0.07) * cos(uTime * 0.45 + seed * 4.0);
                    vec3 w = base - uRayO;
                    vec3 perp = w - uRayD * dot(w, uRayD);
                    float d = length(perp);
                    float near = exp(-d * d / 3.5) * uGust;
                    vec3 away = perp / max(d, 1e-3); away.y = 0.0;
                    wp.xyz += normalize(away + vec3(1e-4)) * near * (0.25 + 0.05 * sin(uTime * 9.0 + seed * 20.0));
                    wp.y -= near * 0.15;
                    vNear = near;
                    vSeed = aSeed;
                    vTw = 0.2 + 0.8 * pow(0.5 + 0.5 * sin(uTime * (0.35 + aSeed * 1.4) + aSeed * 40.0), 3.0);
                    vec4 mv = viewMatrix * wp;
                    gl_Position = projectionMatrix * mv;
                    float size = (2.2 + aSeed * 2.6) * (1.0 + near * 0.8);
                    gl_PointSize = clamp(size * uPR * (45.0 / -mv.z), 1.5 * uPR, 7.0 * uPR);
                }`,
            fragmentShader: `
                uniform vec3 uCold, uRed, uAccA, uAccB;
                uniform float uAccentOn, uWave;
                varying float vTw;
                varying float vSeed;
                varying float vNear;
                varying float vR;
                void main() {
                    float d = length(gl_PointCoord - 0.5) * 2.0;
                    float core = exp(-d * d * 9.0);              // jasny środek
                    float halo = exp(-d * d * 2.5) * 0.35;       // miękka poświata
                    float a = (core + halo) * smoothstep(1.0, 0.7, d);
                    vec3 col = mix(uCold, uRed, step(0.8, vSeed));
                    if (uAccentOn > 0.5) {
                        // większość końcówek w kolorze projektu (fala od środka), co piąta zostaje biała
                        vec3 acc = mix(uAccB, uAccA, smoothstep(uWave - 1.0, uWave + 0.4, vR));
                        col = mix(acc, uCold, step(0.8, vSeed) * 0.85);
                        a *= 1.0 + exp(-(vR - uWave) * (vR - uWave) * 1.5) * 2.0;   // błysk na czole fali
                    }
                    gl_FragColor = vec4(col * a * (vTw + vNear * 1.2) * 0.9, 1.0);
                }`,
        });
        const tipPts = new THREE.Points(tg, tMat);
        tipPts.frustumCulled = false;
        group.add(tipPts);

        /* zarodniki (tylko z akcentem): co jakiś czas od końcówki odrywa się świetlisty punkt i powoli
           dryfuje w górę ku ekranowi, gasnąc po drodze. Cały ruch liczony w shaderze (bez CPU). */
        if (accent) {
            const N = 140, sp = [], sd = [];
            for (let i = 0; i < N; i++) {
                const k = Math.floor(r() * (tips.length / 3)) * 3;
                sp.push(tips[k], tips[k + 1], tips[k + 2]);
                sd.push(r());
            }
            const sg = new THREE.BufferGeometry();
            sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
            sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 1));
            const sMat = new THREE.ShaderMaterial({
                transparent: true, depthWrite: false,
                blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
                blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
                blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
                uniforms: { uTime: grassTime, uPR: tMat.uniforms.uPR, ...acc },
                vertexShader: `
                    attribute float aSeed;
                    uniform float uTime, uPR;
                    varying float vA;
                    void main() {
                        float life = 5.0 + aSeed * 5.0;
                        float ph = fract(uTime / life + aSeed * 7.0);             // 0..1 w cyklu życia
                        vec3 p = position;
                        p.y += ph * (3.5 + aSeed * 4.0);                           // unosi się
                        p.x += sin(ph * 6.0 + aSeed * 30.0) * 0.5 * ph;            // lekko meandruje
                        p.z += cos(ph * 5.0 + aSeed * 17.0) * 0.5 * ph;
                        vA = sin(ph * 3.14159) * smoothstep(0.0, 0.15, ph);          // pojawia się i gaśnie
                        vec4 mv = modelViewMatrix * vec4(p, 1.0);
                        gl_Position = projectionMatrix * mv;
                        gl_PointSize = clamp((1.6 + aSeed * 1.6) * uPR * (45.0 / -mv.z), 1.0 * uPR, 5.0 * uPR);
                    }`,
                fragmentShader: `
                    uniform vec3 uAccB;
                    varying float vA;
                    void main() {
                        float d = length(gl_PointCoord - 0.5) * 2.0;
                        float a = (exp(-d * d * 8.0) + exp(-d * d * 2.0) * 0.3) * smoothstep(1.0, 0.7, d);
                        gl_FragColor = vec4(mix(uAccB, vec3(1.0), 0.25) * a * vA * 0.9, 1.0);
                    }`,
            });
            const spores = new THREE.Points(sg, sMat);
            spores.frustumCulled = false;
            group.add(spores);
        }
    }

    /* ---------- kryształy: kilka dużych monolitów z matowego kwarcu (jak bryła lodu) ----------
       Masywny sześciokątny słup (ok. 1:3) ze ściętym szpicem, wbity skośnie w skałę.
       Materiał: półprzezroczyste, matowe szkło z wewnętrzną fakturą (pęknięcia, zmrożenie),
       prześwietlone czerwonym światłem lasera. */
    if (crystals > 0) {
        const prism = new THREE.CylinderGeometry(0.5, 0.52, 1, 6, 1, false);
        prism.translate(0, 0.5, 0);
        const tip = new THREE.CylinderGeometry(0.12, 0.5, 0.45, 6, 1, false); // ścięty szpic
        tip.translate(0, 1.225, 0);
        const cGeo = mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()]);
        cGeo.computeVertexNormals();
        const frost = stoneTexture().clone();
        frost.repeat.set(1.5, 3);
        frost.needsUpdate = true;
        const cMat = new THREE.MeshPhysicalMaterial({
            color: 0xf2e4e0,
            transmission: 1,
            roughness: 0.38,           // matowe, zmrożone szkło
            roughnessMap: frost,       // nierówne zmatowienie = wrażenie pęknięć w środku
            bumpMap: frost, bumpScale: 0.6,
            thickness: 2.5,
            ior: 1.46,
            attenuationColor: new THREE.Color(0xff6a58),
            attenuationDistance: 6,    // gruba bryła zabarwia się na ciepło od środka
            clearcoat: 1, clearcoatRoughness: 0.1,
            flatShading: true,
            envMap, envMapIntensity: 1.6,
        });
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
        for (let i = 0; i < crystals; i++) {
            // równomiernie dookoła wolnego środka, z lekkim rozrzutem
            const a = (i / crystals) * Math.PI * 2 + r() * 0.9 + seed;
            const d = grassClear + 0.6 + r() * (radius * 0.75 - grassClear - 0.6);
            const h = (3.2 + r() * 2.6) * crystalScale;
            const w = h * (0.3 + r() * 0.1);
            const mesh = new THREE.Mesh(cGeo, cMat);
            p.set(Math.cos(a) * d, 0, Math.sin(a) * d);
            p.y = surface(d) - h * 0.15;                 // wbity w skałę
            mesh.position.copy(p);
            mesh.scale.set(w, h, w);
            // pochylony na zewnątrz, jak wyrastający ze skały monolit
            const tilt = 0.25 + r() * 0.35;
            mesh.quaternion.setFromEuler(e.set(Math.sin(a) * tilt, r() * 6.283, -Math.cos(a) * tilt));
            mesh.castShadow = true;
            group.add(mesh);
        }
    }

    return {
        group,
        bounds: radius * 2 + height,   // promień kuli obejmującej wyspę z odłamkami (do odcinania poza kadrem)
        /* t: czas [s], dt: krok [s], ray: { origin, direction, strength } w przestrzeni świata albo null.
           Unoszące się kamienie: kursor odpycha je (mocniej przy szybkim ruchu) i nadaje im obrót;
           sprężyna z tłumieniem ściąga je z powrotem – ruch ma bezwładność, jak w nieważkości. */
        /* kolor bieżącego projektu: fala od środka wyspy (dotychczasowy kolor zostaje za czołem fali) */
        setAccent(hex) {
            if (!accent) return;
            const next = new THREE.Color(hex);
            const settled = acc.uWave.value > radius * 2;
            if (next.equals(acc.uAccB.value) && settled) return;
            if (settled) acc.uAccA.value.copy(acc.uAccB.value);
            acc.uAccB.value.copy(next);
            acc.uWave.value = 0;
        },
        update(t, dt = 1 / 60, ray = null) {
            if (accent && acc.uWave.value < radius * 2.5) acc.uWave.value += dt * radius * 1.4; // ok. 1,5 s przez wyspę
            // odłamki krążą bardzo powoli wokół wyspy
            debrisGroup.rotation.y = t * 0.015;
            grassTime.value = t;
            if (ray) {
                grassRayO.value.copy(ray.origin);
                grassRayD.value.copy(ray.direction);
                grassGust.value += (Math.min(ray.strength - 0.25, 1.2) - grassGust.value) * Math.min(1, dt * 6);
            } else {
                grassGust.value *= Math.exp(-dt * 3);
            }
            if (!floaters.length) return;
            debrisGroup.updateMatrixWorld();
            const inv = _inv.copy(debrisGroup.matrixWorld).invert();
            let ro = null, rd = null, power = 0;
            if (ray) {
                ro = _ro.copy(ray.origin).applyMatrix4(inv);
                rd = _rd.copy(ray.direction).transformDirection(inv);
                power = ray.strength;
            }
            const h = Math.min(dt, 1 / 30);
            const touched = new Set();
            for (const f of floaters) {
                const pos = _p.copy(f.base).add(f.off);
                if (ro) {
                    _w.copy(pos).sub(ro);
                    const along = _w.dot(rd);
                    _w.addScaledVector(rd, -along);            // prostopadle do promienia spod kursora
                    const dist = _w.length();
                    const reach = 2.2 + f.s.x * 1.5;
                    if (dist < reach && along > 0) {
                        const push = (1 - dist / reach) * power / f.mass;
                        _w.normalize();
                        if (f.grounded) {
                            // po ziemi: odepchnięcie w poziomie + mały podskok, słabsze (tarcie)
                            _w.y = 0;
                            if (_w.lengthSq() > 1e-6) _w.normalize();
                            f.vel.addScaledVector(_w, push * 28 * h);
                            f.vel.y += push * 22 * h;
                        } else {
                            f.vel.addScaledVector(_w, push * 60 * h);
                        }
                        f.spin.x += (_w.z) * push * 3 * h;
                        f.spin.z -= (_w.x) * push * 3 * h;
                    }
                }
                if (f.grounded) {
                    // na ziemi: mocniejsza sprężyna i tłumienie, grawitacja ściąga podskok, nie wpada w skałę
                    f.vel.addScaledVector(f.off, -7 * h);
                    f.vel.y -= 18 * h;
                    f.vel.multiplyScalar(Math.exp(-3.2 * h));
                    f.off.addScaledVector(f.vel, h);
                    if (f.off.y < 0) { f.off.y = 0; if (f.vel.y < 0) f.vel.y *= -0.25; }
                    f.spin.multiplyScalar(Math.exp(-2.5 * h));
                    // obrót wraca do spoczynku – kamień kładzie się z powrotem
                    f.rot.slerp(_qI, 1 - Math.exp(-1.5 * h));
                } else {
                    // nieważkość: miękka sprężyna z dociągnięciem
                    f.vel.addScaledVector(f.off, -4 * h);
                    f.vel.multiplyScalar(Math.exp(-1.8 * h));
                    f.off.addScaledVector(f.vel, h);
                    f.spin.multiplyScalar(Math.exp(-0.9 * h));
                }
                f.rot.multiply(_q.setFromEuler(_e.set(f.spin.x * h, f.spin.y * h, f.spin.z * h)));
                pos.copy(f.base).add(f.off);
                if (!f.grounded) pos.y += Math.sin(t * 0.6 + f.bob) * 0.12; // lekkie unoszenie się w miejscu
                _m.compose(pos, _q.copy(f.q).premultiply(f.rot), f.s);
                f.inst.setMatrixAt(f.i, _m);
                touched.add(f.inst);
            }
            for (const inst of touched) inst.instanceMatrix.needsUpdate = true;
        },
    };
}
