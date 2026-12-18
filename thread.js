/* Laserowa nić (v4) w kolorze akcentu strony.
   - gładka krzywa przez kilka punktów sceny, z niej cienka rurka; grubość liczona w shaderze,
     żeby w oddali nić nie znikała (minimum ~1 px), a blisko kamery robiła się grubą smugą,
   - kolor "przepalony" (HDR) + miękkie halo z drugiej, szerszej rurki (bez kosztownego bloomu),
   - po nici płyną jasne impulsy, a przy wejściu nić rysuje się od początku do końca,
   - kursor odpycha nić; gdy się rusza, nić drga jak trącona struna.
   Punkty są podawane w jednostkach rozmiaru laptopa, więc po podmianie mockupu kształt się dopasuje. */

import * as THREE from 'three';

const ADD_LIGHT = {
        blending: THREE.CustomBlending,          // tylko dodaje światło; krycie płótna zostaje bez zmian
        blendEquation: THREE.AddEquation,       // (inaczej poświata zasłania gradient tła CSS i robi ciemną obwódkę)
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    };

export const THREAD = {
    color: 0xff3a26,   // czerwień lasera (#ff3a26)
    gain: 1.0,         // 1 = dokładnie kolor akcentu (nić rysowana bez filtra tonalnego sceny)
    radius: 0.032,     // cienki rdzeń światła
    minPx: 0.0016,     // minimalna grubość w oddali (ułamek odległości od kamery)
    halo: 9,           // szerokość halo względem rdzenia
    haloGain: 1.0,
    pulseSpacing: 40,  // odstęp impulsów w jednostkach sceny (stały, niezależny od długości nici)
    pulseSpeed: 3.2,
    drawMs: 2600,      // rysowanie nici przy wejściu
    pluck: 1,
};

const VERT = /* glsl */`
uniform float uRadius, uMinPx, uScale, uTime, uVel, uPluck, uLength, uDraw;
uniform vec3 uRayO, uRayD;
varying vec2 vUv;
varying vec3 vWorld, vN;
void main() {
    // rurka ma promień 1 — środek = pozycja - normalna; grubość ustawiamy tutaj
    vec3 center = (modelMatrix * vec4(position - normal, 1.0)).xyz;
    vec3 n = normalize(mat3(modelMatrix) * normal);
    float dist = distance(center, cameraPosition);
    float r = max(uRadius, dist * uMinPx) * uScale;
    // zwężenie przy końcach i przy czole rysowanej nici – światło gaśnie, nie jest ucięte
    float Lv = uv.x * uLength, endL = min(uDraw, 1.0) * uLength;
    r *= smoothstep(0.0, 6.0, Lv) * smoothstep(0.0, 6.0, endL - Lv) * 0.85 + 0.15;

    // kursor: odległość punktu nici od promienia spod kursora
    vec3 w = center - uRayO;
    float along = dot(w, uRayD);
    vec3 perp = w - uRayD * along;
    float d = length(perp);
    vec3 away = perp / max(d, 1e-4);
    float infl = exp(-d * d / 1.6);
    float L = uv.x * uLength;
    float wob = sin(uTime * 34.0 - L * 1.7) * uVel;
    center += away * infl * (0.18 + 0.9 * uVel + wob * 0.35) * uPluck;

    vec3 wp = center + n * r;
    vUv = uv;
    vWorld = wp;
    vN = n;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uTime, uDraw, uPulses, uSpeed, uHalo, uGain, uHead, uHeadAmt, uLength;
varying vec2 vUv;
varying vec3 vWorld, vN;
void main() {
    float s = vUv.x;
    // rysowanie przy wejściu: za czołem nici nic nie ma, czoło świeci najmocniej
    if (s > uDraw) discard;
    float L = s * uLength;   // pozycja na nici w jednostkach sceny
    float head = exp(-pow((L - uDraw * uLength) / 5.0, 2.0)) * step(uDraw, 0.999);
    // głowica prowadząca: jasny punkt, który jedzie po nici razem z kamerą
    head += exp(-pow((L - uHead * uLength) / 3.0, 2.0)) * uHeadAmt;

    vec3 V = normalize(cameraPosition - vWorld);
    float facing = abs(dot(normalize(vN), V));
    // x = odległość od osi nici (0 = środek, 1 = krawędź rurki), odtworzona z kąta patrzenia
    float x = sqrt(max(0.0, 1.0 - facing * facing));

    // spokojny "oddech" jasności wzdłuż nici – bez wyraźnych impulsów
    float breathe = 0.85 + 0.15 * sin(L * 0.08 - uTime * 1.6) * sin(L * 0.031 + uTime * 0.7);
    // światełko przewodnie: jasna kometa płynąca wzdłuż nici, z ogonem gasnącym za nią
    float span = uLength;
    float pos = mod(uTime * 22.0, span + 60.0) - 30.0;      // ok. 22 jednostek na sekundę
    float d = L - pos;
    float comet = d > 0.0 ? exp(-d * d / 4.0) : exp(d / 18.0); // przód ostry, tył długi ogon
    comet += exp(-pow((L - uHead * uLength) / 4.0, 2.0)) * uHeadAmt; // punkt przy kamerze (przewijanie)

    vec3 col;
    if (uHalo > 0.5) {
        // poświata: miękka, gaśnie do zera na brzegu; mocniej wokół komety
        float fall = pow(1.0 - x, 3.0) * exp(-x * 4.0);
        col = uColor * uGain * fall * (0.45 * breathe + comet * 2.2 + head * 2.0);
    } else {
        // cienki rdzeń światła: biało-różowy środek, czerwone brzegi, wszystko płynnie
        float core = exp(-x * x * 7.0);
        vec3 tint = mix(uColor, vec3(1.0, 0.86, 0.8), core * (0.5 + comet * 0.5));
        col = tint * uGain * core * (0.9 * breathe + comet * 2.5 + head * 2.0);
    }
    float endL = min(uDraw, 1.0) * uLength;
    col *= smoothstep(0.0, 8.0, L) * smoothstep(0.0, 8.0, endL - L);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
}
`;

export function createThread(points) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
    const length = curve.getLength();
    const geo = new THREE.TubeGeometry(curve, Math.min(20000, Math.floor(length * 24)), 1, 8, false);

    const shared = {
        uTime: { value: 0 }, uDraw: { value: 0 }, uLength: { value: length },
        uHead: { value: 0 }, uHeadAmt: { value: 0 },
        uRayO: { value: new THREE.Vector3(0, 1e4, 0) }, uRayD: { value: new THREE.Vector3(0, 1, 0) },
        uVel: { value: 0 }, uPluck: { value: THREAD.pluck },
        uRadius: { value: THREAD.radius }, uMinPx: { value: THREAD.minPx },
        uPulses: { value: THREAD.pulseSpacing }, uSpeed: { value: THREAD.pulseSpeed },
        uColor: { value: new THREE.Color(THREAD.color) },
    };

    const coreMat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG,
        uniforms: { ...shared, uScale: { value: 1 }, uHalo: { value: 0 }, uGain: { value: THREAD.gain } },
        toneMapped: false,
        transparent: true, depthWrite: false,
        ...ADD_LIGHT,                  // przerwy między włóknami są przezroczyste, światło się sumuje
    });
    const haloMat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG,
        uniforms: { ...shared, uScale: { value: THREAD.halo }, uHalo: { value: 1 }, uGain: { value: THREAD.haloGain } },
        transparent: true, depthWrite: false, toneMapped: false,
        ...ADD_LIGHT,
    });

    const group = new THREE.Group();
    const core = new THREE.Mesh(geo, coreMat);
    const halo = new THREE.Mesh(geo, haloMat);
    core.frustumCulled = halo.frustumCulled = false;
    halo.renderOrder = 1;
    group.add(core, halo);

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let vel = 0, lastX = null, lastY = null;

    // próbki krzywej do szukania miejsca na nici najbliższego punktowi (np. celowi kamery)
    const SAMPLES = 600;
    const samples = curve.getSpacedPoints(SAMPLES);
    function nearestS(p) {
        let best = Infinity, bi = 0;
        for (let i = 0; i <= SAMPLES; i++) {
            const d = samples[i].distanceToSquared(p);
            if (d < best) { best = d; bi = i; }
        }
        return bi / SAMPLES;
    }

    return {
        group,
        curve,
        nearestS,
        /* głowica: s = pozycja na nici 0..1, amt = jasność (0 = brak) */
        setHead(sPos, amt) {
            shared.uHead.value = sPos;
            shared.uHeadAmt.value = amt;
        },
        /* t: czas w s; draw: 0..1; pointer: { x, y } w 0..1 (y od dołu) albo null */
        update(t, draw, camera, pointer, dt) {
            shared.uTime.value = t;
            shared.uDraw.value = draw;
            if (pointer) {
                ndc.set(pointer.x * 2 - 1, pointer.y * 2 - 1);
                ray.setFromCamera(ndc, camera);
                shared.uRayO.value.copy(ray.ray.origin);
                shared.uRayD.value.copy(ray.ray.direction);
                if (lastX !== null) {
                    const sp = Math.hypot(pointer.x - lastX, pointer.y - lastY) / Math.max(dt, 1e-3);
                    vel += (Math.min(sp * 0.6, 1.5) - vel) * Math.min(1, dt * 10);
                }
                lastX = pointer.x; lastY = pointer.y;
            }
            vel *= Math.exp(-dt * 3);
            shared.uVel.value = vel;
        },
    };
}
