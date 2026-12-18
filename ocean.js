/* Głębia oceanu (v4) — otoczenie zamiast prętów.
   - dno: łagodne wydmy, ruchome refleksy światła (kaustyki) i zanik w głąb — krawędź dna
     przechodzi w tło CSS (gradient wody za przezroczystym płótnem), więc nie ma horyzontu,
   - "morski śnieg": tysiące drobinek dryfujących w dół; im dalej od płaszczyzny ostrości,
     tym większe i bledsze (rozmycie jak z obiektywu); kursor je rozgarnia,
   - bąbelki: wznoszą się z kilku miejsc na dnie, chwieją się na boki, mają jasny brzeg i odblask.
   Dwie palety: ciemna (głęboka woda) i jasna (płytka, turkusowa). */

import * as THREE from 'three';

const ADD_LIGHT = {
        blending: THREE.CustomBlending,          // tylko dodaje światło; krycie płótna zostaje bez zmian
        blendEquation: THREE.AddEquation,       // (inaczej poświata zasłania gradient tła CSS i robi ciemną obwódkę)
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    };

export const OCEAN = {
    // sekcja 1: czerń i czerwień – głęboki kosmos na dnie oceanu, żadnego niebieskiego
    dark: {
        sand: 0x070505, caustic: [0.55, 0.14, 0.1], fade: 0x000000, glow: [0.11, 0.012, 0.008],
        snow: [1.0, 0.88, 0.82], snowAmt: 0.9, bubble: [0.85, 0.8, 0.78], bubbleAmt: 0.5,
    },
    // sekcja 2: zielona poświata (#0e3b1d, kurz #9fe0ab)
    // sekcja 2 ma tę samą paletę co sekcja 1 (czerń i czerwień) – bez zielonej poświaty
    green: {
        caustic: [0.55, 0.14, 0.1], glow: [0.11, 0.012, 0.008], snow: [1.0, 0.62, 0.5],
    },
    light: {
        sand: 0xd7d1bd, caustic: [0.95, 1.0, 0.98], fade: 0x8fc2c7, glow: [0.25, 0.3, 0.3],
        snow: [1.0, 1.0, 1.0], snowAmt: 0.5, bubble: [1.0, 1.0, 1.0], bubbleAmt: 0.85,
    },
    snowCount: 2400,
    bubbleCount: 0, // słupy bąbli usunięte – zostaje sam kurz/plankton z rozmyciem
};

/* wspólne: odległość punktu od promienia spod kursora (do rozgarniania) */
const CURSOR = /* glsl */`
uniform vec3 uRayO, uRayD;
uniform float uCursorVel;
vec3 cursorPush(vec3 p, float radius, float strength) {
    vec3 w = p - uRayO;
    float along = dot(w, uRayD);
    vec3 perp = w - uRayD * along;
    float d = length(perp);
    float infl = exp(-d * d / radius);
    return perp / max(d, 1e-4) * infl * strength * (0.5 + uCursorVel * 1.6);
}
`;

/* ---------- dno ---------- */
function buildSeabed(pal) {
    const size = 240, seg = 220;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const r = Math.hypot(x, z);
        // wydmy: kilka fal o różnych kierunkach; płasko pod laptopem
        const h = Math.sin(x * 0.11 + z * 0.05) * 0.9 + Math.sin(x * 0.04 - z * 0.13 + 1.7) * 1.2
            + Math.sin(x * 0.31 + z * 0.27) * 0.18;
        const flat = THREE.MathUtils.smoothstep(r, 4, 16);
        pos.setY(i, h * flat - 0.05 * flat);
    }
    geo.computeVertexNormals();

    const uniforms = {
        uTime: { value: 0 },
        uCaustic: { value: new THREE.Color(...pal.caustic) },
        uCausticAmt: { value: 0.3 },
        uPool: { value: new THREE.Vector3() },
        uGlow: { value: new THREE.Color(...pal.glow) },
        uFade: { value: new THREE.Color(pal.fade) },
    };
    const mat = new THREE.MeshStandardMaterial({ color: pal.sand, roughness: 0.95, metalness: 0, transparent: true, depthWrite: true });
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', `#include <common>
varying vec3 vWPos;
uniform float uTime;
uniform vec3 uCaustic, uFade, uGlow, uPool;
uniform float uCausticAmt;
// kaustyki: pole falujące samo w sobie, jasne cienkie żyłki tam, gdzie fala przechodzi przez zero
float caustic(vec2 p, float t) {
    vec2 q = p * 0.42;
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        q += 0.42 * vec2(sin(q.y * 1.7 + t * 0.55 + fi), cos(q.x * 1.5 - t * 0.47 + fi * 1.3));
    }
    float v = sin(q.x * 2.0) * sin(q.y * 2.0);
    return pow(1.0 - abs(v), 9.0);
}`)
            .replace('#include <opaque_fragment>', `
    float rr = length(vWPos.xz - uPool.xz);
    // dwie warstwy w różnej skali; druga rozbija pierwszą, żeby wzór nie wyglądał jak dno basenu
    float c = caustic(vWPos.xz * 1.6, uTime * 0.8) * caustic(vWPos.xz * 2.7 + 7.0, uTime * 1.1) * 2.2
            + caustic(vWPos.xz * 1.6, uTime * 0.8) * 0.18;
    // krąg światła wokół laptopa: poświata + refleksy tylko w nim; dalej czerń
    float pool = exp(-rr * rr / 48.0);
    outgoingLight += uGlow * pool;
    outgoingLight += uCaustic * c * pool * uCausticAmt;
    outgoingLight = mix(outgoingLight, uFade, smoothstep(6.0, 30.0, rr));
    diffuseColor.a *= 1.0 - smoothstep(22.0, 48.0, rr);
#include <opaque_fragment>`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return { mesh, mat, uniforms };
}

/* ---------- drobinki i bąbelki: jeden shader punktów, dwa tryby ---------- */
const PARTICLE_VERT = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uMode, uSize, uFocus, uProjScale, uPixelRatio, uAmt;
uniform vec3 uBox, uCenter;
uniform vec3 uVents[3];
varying float vA;
varying float vSeed;
varying float vSoft;
${CURSOR}
void main() {
    vec3 wp;
    float fade = 1.0;
    float t = uTime;
    if (uMode < 0.5) {
        // bąble powietrza: pudełko wokół sceny, powolne unoszenie,
        // lekkie kołysanie na boki, zawijanie na brzegach
        // gwiazdy: prawie nieruchome – bardzo powolny dryf, bez kołysania
        vec3 drift = vec3(0.0, t * 0.0015 * (0.4 + aSeed.x), t * 0.0008);
        vec3 local = fract(position + drift) - 0.5;
        wp = uCenter + local * uBox;
        vec3 al = abs(local) * 2.0;
        fade = 1.0 - smoothstep(0.7, 1.0, max(al.x, max(al.y, al.z)));
    } else {
        // bąbelki: wznoszą się z jednego z trzech miejsc na dnie, chwieją się na boki
        int vi = int(floor(aSeed.w * 2.999));
        vec3 vent = vi == 0 ? uVents[0] : (vi == 1 ? uVents[1] : uVents[2]);
        float h = fract(position.y + t * (0.035 + aSeed.x * 0.04));
        float H = uBox.y;
        float wob = sin(t * (1.5 + aSeed.y * 2.0) + aSeed.z * 20.0) * (0.12 + h * 0.5);
        wp = vent + vec3((position.x - 0.5) * 1.2 + wob, h * H, (position.z - 0.5) * 1.2 + cos(t * 1.3 + aSeed.y * 9.0) * 0.15);
        fade = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.75, 1.0, h));
    }
    if (uMode > 0.5) wp += cursorPush(wp, 1.4, 0.6); // gwiazdy nie reagują na kursor

    vec4 mv = viewMatrix * vec4(wp, 1.0);
    float z = max(-mv.z, 0.01);
    float coc = abs(1.0 - uFocus / z);
    // głębia ostrości: ostre przy laptopie, poza tą płaszczyzną coraz większe i bledsze krążki
    float bokeh = 1.0 + min(coc * 1.2, 0.8); // bez dużych rozmytych kul – drobinki zostają punktami jak gwiazdy
    float worldSize = uSize * (0.35 + aSeed.x * aSeed.x * 1.6);
    gl_PointSize = clamp(worldSize * uProjScale / z * bokeh, 1.0 * uPixelRatio, 5.0 * uPixelRatio);
    float tw = 0.85 + 0.15 * sin(t * (0.8 + aSeed.y * 1.5) + aSeed.z * 30.0); // spokojne migotanie
    // im bardziej rozmyta plamka, tym słabsza (energia rozkłada się na większe pole)
    vA = uAmt * fade * (uMode < 0.5 ? tw : 1.0) / (0.25 + bokeh * 0.35 + bokeh * bokeh * 0.06);
    vSoft = clamp((bokeh - 1.0) / 6.0, 0.0, 1.0);
    vSeed = aSeed.y;
    gl_Position = projectionMatrix * mv;
}
`;

const PARTICLE_FRAG = /* glsl */`
uniform float uMode, uLight;
uniform vec3 uColor;
varying float vA;
varying float vSeed;
varying float vSoft;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    float a;
    if (uMode < 0.5) {
        // drobinka: miękki krążek z delikatnie jaśniejszym brzegiem (jak plamka bokeh)
        // ostra drobinka w płaszczyźnie ostrości; poza nią miękka plama z ledwie zaznaczonym brzegiem
        // ostra: mały jasny punkt; rozmyta: miękka plamka (gauss), ledwie jaśniejszy brzeg
        // gwiazda: ostry, jasny środek i krótka poświata
        a = exp(-d * d * 14.0) + exp(-d * d * 3.0) * 0.25;
    } else {
        // bąbelek: przezroczysty środek, jasna obwódka i mały odblask u góry z lewej
        float ring = smoothstep(1.0, 0.86, d) * smoothstep(0.5, 0.88, d);
        float spec = smoothstep(0.32, 0.0, length(c - vec2(-0.17, 0.17)));
        a = ring * 0.9 + spec * 0.9 + smoothstep(1.0, 0.0, d) * 0.06;
    }
    float k = vA * a;
    if (k < 0.0005) discard;
    // ciemna woda: światło się dodaje; jasna woda: zwykła przezroczystość (inaczej bąble robią się czarne)
    gl_FragColor = uLight > 0.5 ? vec4(uColor, min(k, 1.0)) : vec4(uColor * k, 1.0);
}
`;

function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function buildParticles(count, mode, opts, shared) {
    const r = rng(opts.seed);
    const pos = new Float32Array(count * 3), seed = new Float32Array(count * 4);
    for (let i = 0; i < count * 3; i++) pos[i] = r();
    for (let i = 0; i < count * 4; i++) seed[i] = r();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const uniforms = {
        ...shared,
        uMode: { value: mode },
        uSize: { value: opts.size },
        uAmt: { value: 1 },
        uBox: { value: new THREE.Vector3(...opts.box) },
        uCenter: { value: new THREE.Vector3(...opts.center) },
        uVents: { value: opts.vents || [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
        uColor: { value: new THREE.Color(1, 1, 1) },
        uLight: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
        vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, uniforms,
        transparent: true, depthWrite: false, ...ADD_LIGHT,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    return { pts, uniforms };
}

/* center: punkt, na którym stoi laptop; unit: połowa dłuższego boku laptopa */
export function createOcean({ center = new THREE.Vector3(), unit = 2, theme = 'dark', seabed = true } = {}) {
    const group = new THREE.Group();
    let pal = theme === 'light' ? OCEAN.light : OCEAN.dark;

    const bed = buildSeabed(pal);
    if (seabed) group.add(bed.mesh); // v4: zamiast dna skalne wyspy (terrain.js)

    const shared = {
        uTime: { value: 0 }, uFocus: { value: 30 }, uProjScale: { value: 800 }, uPixelRatio: { value: 1 },
        uRayO: { value: new THREE.Vector3(0, 1e4, 0) }, uRayD: { value: new THREE.Vector3(0, 1, 0) },
        uCursorVel: { value: 0 },
    };

    const snow = buildParticles(OCEAN.snowCount, 0, {
        seed: 9, size: 0.012, box: [64, 26, 64], center: [center.x, center.y + 9, center.z],
    }, shared);
    const vents = [
        new THREE.Vector3(center.x - unit * 3.2, center.y, center.z - unit * 2.4),
        new THREE.Vector3(center.x + unit * 2.6, center.y, center.z - unit * 3.6),
        new THREE.Vector3(center.x + unit * 4.4, center.y, center.z + unit * 0.6),
    ];
    const bubbles = buildParticles(OCEAN.bubbleCount, 1, {
        seed: 21, size: 0.09, box: [1, 18, 1], center: [0, 0, 0], vents,
    }, shared);
    group.add(snow.pts, bubbles.pts);

    let mix = 0;
    const cA = new THREE.Color(), cB = new THREE.Color();
    function applyMix() {
        if (pal !== OCEAN.dark) return;
        const g = OCEAN.green;
        bed.uniforms.uCaustic.value.copy(cA.setRGB(...pal.caustic)).lerp(cB.setRGB(...g.caustic), mix);
        bed.uniforms.uGlow.value.copy(cA.setRGB(...pal.glow)).lerp(cB.setRGB(...g.glow), mix);
        snow.uniforms.uColor.value.copy(cA.setRGB(...pal.snow)).lerp(cB.setRGB(...g.snow), mix);
    }
    /* przelot między sekcjami: m = 0..1 (paleta), center = środek sceny pod kamerą */
    function setTour(m, center, cam) {
        mix = m;
        bed.uniforms.uPool.value.copy(center);
        // pudełko z drobinkami w połowie drogi między kamerą a celem – przy ruchu kamery
        // drobinki tuż przed obiektywem mijają ją jak w czasie nurkowania
        if (cam) snow.uniforms.uCenter.value.lerpVectors(cam, center, 0.45);
        else snow.uniforms.uCenter.value.set(center.x, center.y + 9, center.z);
        applyMix();
    }

    function setTheme(t) {
        pal = t === 'light' ? OCEAN.light : OCEAN.dark;
        bed.mat.color.set(pal.sand);
        bed.uniforms.uCaustic.value.setRGB(...pal.caustic);
        bed.uniforms.uFade.value.set(pal.fade);
        bed.uniforms.uGlow.value.setRGB(...pal.glow);
        snow.uniforms.uColor.value.setRGB(...pal.snow);
        snow.uniforms.uAmt.value = pal.snowAmt;
        bubbles.uniforms.uColor.value.setRGB(...pal.bubble);
        bubbles.uniforms.uAmt.value = pal.bubbleAmt;
        // na jasnej wodzie dodawanie światła ginie — zwykłe mieszanie
        for (const m of [snow.pts.material, bubbles.pts.material]) {
            if (t === 'light') m.blending = THREE.NormalBlending;
            else Object.assign(m, ADD_LIGHT);
        }
        snow.pts.material.needsUpdate = bubbles.pts.material.needsUpdate = true;
        snow.uniforms.uLight.value = bubbles.uniforms.uLight.value = t === 'light' ? 1 : 0;
        applyMix();
    }
    setTheme(theme);

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let vel = 0, lx = null, ly = null;

    function update(t, dt, camera, renderer, focus, pointer) {
        shared.uTime.value = t;
        bed.uniforms.uTime.value = t;
        const h = renderer.domElement.height;
        shared.uProjScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (camera.view && camera.view.enabled ? camera.view.height / camera.view.fullHeight : 1);
        shared.uPixelRatio.value = renderer.getPixelRatio();
        shared.uFocus.value = focus;
        if (pointer) {
            ndc.set(pointer.x * 2 - 1, pointer.y * 2 - 1);
            ray.setFromCamera(ndc, camera);
            shared.uRayO.value.copy(ray.ray.origin);
            shared.uRayD.value.copy(ray.ray.direction);
            if (lx !== null) {
                const sp = Math.hypot(pointer.x - lx, pointer.y - ly) / Math.max(dt, 1e-3);
                vel += (Math.min(sp * 0.6, 1.5) - vel) * Math.min(1, dt * 10);
            }
            lx = pointer.x; ly = pointer.y;
        } else {
            shared.uRayO.value.set(0, 1e4, 0);
        }
        vel *= Math.exp(-dt * 3);
        shared.uCursorVel.value = vel;
    }

    return { group, update, setTheme, setTour };
}
