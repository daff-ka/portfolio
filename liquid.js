/* Ciecz za kursorem (v4).
   1) mapa wysokości w niskiej rozdzielczości liczona równaniem fali (z tłumieniem i lepkością),
   2) kursor dolewa do niej miękką kreskę od poprzedniej do obecnej pozycji,
   3) gotowy obraz sceny przesuwa się zgodnie ze spadkiem mapy; czerwony mniej, niebieski bardziej,
      a na zboczach fali łapie się trochę światła.
   Każdy renderer (podłoże i laptop w wariancie "split") ma własną instancję, ale obie dostają
   te same dane kursora, więc fale w obu warstwach są identyczne. */

import * as THREE from 'three';

export const LIQUID = {
    res: 256,        // rozdzielczość mapy wysokości (dłuższy bok); telefon: 160
    strength: 0.42,  // siła przesunięcia obrazu; dotyk: 0.22
    splat: 0.12,     // ile "cieczy" dolewa ruch kursora
    radius: 0.032,   // promień śladu (w wysokościach ekranu)
    damp: 0.991,     // tłumienie fali (bliżej 1 = dłużej faluje)
    visc: 0.12,      // lepkość: ślad trzyma się w ogon za kursorem zamiast rozbiegać w kręgi
    sheen: 0.12,     // odblask na zboczach fali (mocniejszy daje szarą mgłę na czarnym podłożu)
};

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// krok symulacji: r = obecna wysokość, g = poprzednia
const SIM = /* glsl */`
varying vec2 vUv;
uniform sampler2D tPrev;
uniform vec2 uTexel, uA, uB;
uniform float uSplat, uRadius, uAspect, uDamp, uVisc;
void main() {
    vec4 c = texture2D(tPrev, vUv);
    float n = texture2D(tPrev, vUv + vec2(uTexel.x, 0.0)).r + texture2D(tPrev, vUv - vec2(uTexel.x, 0.0)).r
            + texture2D(tPrev, vUv + vec2(0.0, uTexel.y)).r + texture2D(tPrev, vUv - vec2(0.0, uTexel.y)).r;
    float h = (n * 0.5 - c.g) * uDamp;
    h = mix(h, n * 0.25, uVisc);
    if (uSplat > 0.0) {
        vec2 asp = vec2(uAspect, 1.0);
        vec2 pa = (vUv - uA) * asp, ba = (uB - uA) * asp;
        float k = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
        vec2 q = pa - ba * k;
        h += uSplat * exp(-dot(q, q) / (uRadius * uRadius));
    }
    gl_FragColor = vec4(h, c.r, 0.0, 1.0);
}
`;

// złożenie: obraz sceny przesunięty spadkiem mapy + rozszczepienie kolorów + odblask
const COMP = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tLiquid;
uniform vec2 uLiquidTexel;
uniform float uAspect, uStrength, uSheen, uCA;
void main() {
    vec2 tx = vec2(uLiquidTexel.x, 0.0), ty = vec2(0.0, uLiquidTexel.y);
    vec2 g = vec2(texture2D(tLiquid, vUv + tx).r - texture2D(tLiquid, vUv - tx).r,
                  texture2D(tLiquid, vUv + ty).r - texture2D(tLiquid, vUv - ty).r);
    vec2 lq = g * uStrength / vec2(uAspect, 1.0);
    // aberracja chromatyczna obiektywu: rośnie z kwadratem odległości od środka (najmocniej w rogach)
    vec2 cc = vUv - 0.5;
    float r2 = dot(cc, cc);
    vec2 ca = cc * r2 * r2 * uCA; // tylko przy samych rogach, subtelnie
    vec4 cg = texture2D(tScene, vUv + lq);
    vec4 cr = texture2D(tScene, vUv + lq * 0.62 + ca);
    vec4 cb = texture2D(tScene, vUv + lq * 1.38 - ca);
    vec4 col = vec4(cr.r, cg.g, cb.b, max(cg.a, max(cr.a, cb.a)));
    float sheen = dot(g, vec2(-0.6, 0.8)) * uStrength * 9.0;
    col.rgb += max(sheen, 0.0) * uSheen * col.a;
    // obrazy z projektami (ekran, kafle Próbnika) zapisują w scenie alfa 0,5 – omijają filmowe
    // mapowanie tonów, które spłaszcza kontrast i szarzy czernie; pokazują nagranie w oryginalnych kolorach
    float ui = clamp(1.0 - abs(cg.a - 0.5) * 8.0, 0.0, 1.0);
    vec3 raw = col.rgb;
    gl_FragColor = vec4(col.rgb, mix(col.a, 1.0, ui));
    #include <tonemapping_fragment>
    gl_FragColor.rgb = mix(gl_FragColor.rgb, raw, ui);
    #include <colorspace_fragment>
}
`;

/* Wspólny stan kursora — liczony raz na klatkę, czytany przez wszystkie instancje */
export function createPointer(el) {
    const p = { x: 0.5, y: 0.5, live: false, coarse: matchMedia('(pointer: coarse)').matches, last: 0 };
    const move = (e) => {
        const r = el.getBoundingClientRect();
        p.x = (e.clientX - r.left) / r.width;
        p.y = 1 - (e.clientY - r.top) / r.height;
        p.live = true;
        p.last = performance.now();
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', move, { passive: true });
    document.addEventListener('pointerleave', () => { p.live = false; });
    return p;
}

/* opts.ca > 0: obraz zawsze przechodzi przez złożenie (stała aberracja w rogach), nie tylko przy fali */
export function createLiquid(renderer, opts = {}) {
    const quadScene = new THREE.Scene();
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    quadScene.add(quad);

    const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
    let liqA = new THREE.WebGLRenderTarget(8, 8, rtOpts);
    let liqB = new THREE.WebGLRenderTarget(8, 8, rtOpts);

    const simMat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: SIM, depthTest: false, depthWrite: false, toneMapped: false,
        uniforms: {
            tPrev: { value: null }, uTexel: { value: new THREE.Vector2() },
            uA: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() },
            uSplat: { value: 0 }, uRadius: { value: LIQUID.radius }, uAspect: { value: 1 },
            uDamp: { value: LIQUID.damp }, uVisc: { value: LIQUID.visc },
        },
    });
    const compMat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: COMP, depthTest: false, depthWrite: false,
        blending: THREE.NoBlending, toneMapped: true,
        uniforms: {
            tScene: { value: rtScene.texture }, tLiquid: { value: liqA.texture },
            uLiquidTexel: { value: new THREE.Vector2() }, uAspect: { value: 1 },
            uStrength: { value: 0 }, uSheen: { value: LIQUID.sheen }, uCA: { value: 0 },
        },
    });

    const st = { x: 0.5, y: 0.5, has: false, acc: 0, still: 1e3, live: false, aspect: 1 };

    function pass(mat, target) {
        quad.material = mat;
        renderer.setRenderTarget(target);
        renderer.render(quadScene, quadCam);
    }

    function clear() {
        const prev = renderer.getRenderTarget();
        const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
        renderer.setClearColor(0x000000, 0);
        for (const t of [liqA, liqB]) { renderer.setRenderTarget(t); renderer.clear(true, false, false); }
        renderer.setClearColor(cc, ca);
        renderer.setRenderTarget(prev);
    }

    function setSize(w, h) {
        const dpr = renderer.getPixelRatio();
        rtScene.setSize(Math.round(w * dpr), Math.round(h * dpr));
        const a = w / h;
        const res = matchMedia('(pointer: coarse)').matches ? 160 : LIQUID.res;
        const lw = Math.max(8, Math.round(a >= 1 ? res : res * a));
        const lh = Math.max(8, Math.round(a >= 1 ? res / a : res));
        if (lw !== liqA.width || lh !== liqA.height) {
            liqA.setSize(lw, lh);
            liqB.setSize(lw, lh);
            clear();
            st.live = false;
        }
        st.aspect = a;
        simMat.uniforms.uTexel.value.set(1 / lw, 1 / lh);
        simMat.uniforms.uAspect.value = a;
        compMat.uniforms.uLiquidTexel.value.set(1 / lw, 1 / lh);
        compMat.uniforms.uAspect.value = a;
    }

    // krok symulacji ze stałym krokiem 60 Hz (fale biegną tak samo przy 60 i 120 Hz)
    function step(pointer, dt) {
        const u = simMat.uniforms, r = st.aspect;
        const live = pointer.live && performance.now() - pointer.last < 120;
        const i = pointer.x, a = pointer.y;
        let o = st.x, s = st.y;
        if (!st.has || Math.hypot((i - o) * r, a - s) > 0.35 || !live) { o = i; s = a; st.has = live; }
        const moving = Math.hypot((i - o) * r, a - s) > 1e-4;
        st.still = moving ? 0 : st.still + dt;
        if (st.still > 6) { // po 6 s bez ruchu: wyczyść i przestań liczyć
            if (st.live) { clear(); st.live = false; }
            st.x = i; st.y = a; st.acc = 0;
            return false;
        }
        st.live = true;
        st.acc = Math.min(st.acc + dt, 4 / 60);
        const n = Math.floor(st.acc * 60 + 1e-6);
        st.acc -= n / 60;
        u.uDamp.value = LIQUID.damp; u.uVisc.value = LIQUID.visc; u.uRadius.value = LIQUID.radius;
        for (let c = 0; c < n; c++) {
            const d0 = c / n, d1 = (c + 1) / n;
            u.uA.value.set(o + (i - o) * d0, s + (a - s) * d0);
            u.uB.value.set(o + (i - o) * d1, s + (a - s) * d1);
            const seg = Math.hypot((i - o) * r, a - s) / n;
            u.uSplat.value = moving ? LIQUID.splat * Math.min(1, seg * 30) : 0;
            u.tPrev.value = liqA.texture;
            pass(simMat, liqB);
            [liqA, liqB] = [liqB, liqA];
        }
        st.x = i; st.y = a;
        return true;
    }

    function render(scene, camera, pointer, dt) {
        const active = step(pointer, dt);
        compMat.uniforms.uCA.value = opts.ca || 0;
        if (!active && !opts.ca) { // nic nie faluje — rysuj prosto na ekran, bez dodatkowych przebiegów
            renderer.setRenderTarget(null);
            renderer.render(scene, camera);
            return;
        }
        renderer.setRenderTarget(rtScene);
        renderer.render(scene, camera);
        compMat.uniforms.tLiquid.value = liqA.texture;
        compMat.uniforms.uStrength.value = LIQUID.strength * (pointer.coarse ? 0.22 / 0.42 : 1);
        pass(compMat, null);
    }

    return { setSize, render };
}
