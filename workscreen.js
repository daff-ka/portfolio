/* Ekran z pracami (v4, sekcja 3) –.
   Gruba, zaokrąglona rama urządzenia unosi się przy znaku; na ekranie nagranie projektu.
   Po najechaniu na projekt z listy ekran przełącza obraz: rama faluje, obraz na chwilę się
   wygina i rozszczepia na kolory, potem wraca do spoczynku.

   items: [{ video?: url, image?: url, title: string }] – bez nagrania rysowana jest plansza z nazwą
   (ZAŚLEPKA do podmiany na nagranie pracy). */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 9.6, H = 6;            // rozmiar ekranu (16:10)

function placeholderTexture(title, i) {
    const cv = document.createElement('canvas');
    cv.width = 1280; cv.height = 800;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 1280, 800);
    gr.addColorStop(0, '#16090a');
    gr.addColorStop(1, ['#3a0f0a', '#2a0c14', '#1f1210'][i % 3]);
    g.fillStyle = gr;
    g.fillRect(0, 0, 1280, 800);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '300 96px Geist, system-ui, sans-serif';
    g.fillText(title, 90, 430);
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.font = '400 30px Geist, system-ui, sans-serif';
    g.fillText('nagranie projektu – wkrótce', 94, 490);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

async function videoTexture(url) {
    // plik w całości (Blob) – pętla działa także na prostym serwerze bez zapytań Range
    const blob = await (await fetch(url)).blob();
    const v = document.createElement('video');
    v.src = URL.createObjectURL(blob);
    v.muted = true; v.loop = true; v.playsInline = true;
    v.play().catch(() => {});
    const t = new THREE.VideoTexture(v);
    t.colorSpace = THREE.SRGBColorSpace;
    // mipmapy: pomniejszone nagranie bez migotania i poszarpanych krawędzi drobnego tekstu
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return { tex: t, video: v };
}

export function createWorkScreen(items) {
    const group = new THREE.Group();
    const shared = { uTime: { value: 0 }, uWarp: { value: 0 } };

    // rama: gruby, zaokrąglony prostokąt z ciemnego, błyszczącego materiału; faluje razem z ekranem
    const frameMat = new THREE.MeshPhysicalMaterial({
        color: 0x141012, metalness: 0.3, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08,
    });
    const wobble = `
        float wv = sin(transformed.x * 0.55 + uTime * 5.0) * cos(transformed.y * 0.8 - uTime * 3.7);
        transformed.z += (wv * 0.5 + 0.5) * 0.45 * uWarp;   // tylko do przodu – nigdy w ramę
        transformed.x += sin(transformed.y * 0.9 + uTime * 4.0) * 0.18 * uWarp;`;
    // rama jest sztywna – faluje tylko obraz (inaczej rama przebija ekran i robi czarne plamy)
    const frame = new THREE.Mesh(new RoundedBoxGeometry(W + 0.9, H + 0.9, 0.55, 6, 0.4), frameMat);
    group.add(frame);

    // ekran: obraz z falowaniem i rozszczepieniem kolorów przy przełączaniu
    const screenMat = new THREE.ShaderMaterial({
        uniforms: { ...shared, tMap: { value: null }, tPrev: { value: null }, uMix: { value: 1 }, uAlpha: { value: 1 }, uDecMap: { value: 0 }, uDecPrev: { value: 0 } },
        toneMapped: false,
        vertexShader: `
            uniform float uTime, uWarp;
            varying vec2 vUv;
            void main() {
                vUv = uv;
                vec3 transformed = position;
                ${wobble}
                transformed.z += 0.38;            // wyraźnie przed przednią ścianą ramy (0.275)
                gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
            }`,
        fragmentShader: `
            uniform sampler2D tMap, tPrev;
            uniform float uTime, uWarp, uMix, uAlpha, uDecMap, uDecPrev;
            varying vec2 vUv;
            // Nagrania (VideoTexture) trafiają do karty bez dekodowania sRGB – three.js dekoduje je tylko
            // we wbudowanych materiałach. W tym shaderze robimy to sami, inaczej obraz był podwójnie
            // rozjaśniony (ciemne karty wychodziły szare, kolory sprane).
            vec3 toLinear(vec3 c) {
                return mix(pow(c * 0.9478672986 + vec3(0.0521327014), vec3(2.4)), c * 0.0773993808, vec3(lessThanEqual(c, vec3(0.04045))));
            }
            vec3 samp(sampler2D t, vec2 uv, float ca, float dec) {
                vec3 c = vec3(texture2D(t, uv + vec2(ca, 0.0)).r, texture2D(t, uv).g, texture2D(t, uv - vec2(ca, 0.0)).b);
                return dec > 0.5 ? toLinear(c) : c;
            }
            void main() {
                vec2 uv = vUv;
                // fala przy przełączaniu: obraz płynie jak przez wodę
                uv.x += sin(uv.y * 14.0 + uTime * 7.0) * 0.025 * uWarp;
                uv.y += sin(uv.x * 9.0 - uTime * 5.0) * 0.02 * uWarp;
                float ca = 0.02 * uWarp;          // rozszczepienie tylko przy przełączaniu – w spoczynku obraz ostry
                vec3 c = mix(samp(tPrev, uv, ca, uDecPrev), samp(tMap, uv, ca, uDecMap), uMix);
                // tylko ledwie ciemniejsze brzegi (bez odblasku – zasłaniał projekt)
                float v = smoothstep(0.0, 0.04, vUv.x) * smoothstep(0.0, 0.04, 1.0 - vUv.x) * smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.04, 1.0 - vUv.y);
                c *= 0.9 + 0.1 * v;
                gl_FragColor = vec4(c, uAlpha);
                #include <colorspace_fragment>
            }`,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 48, 32), screenMat);
    group.add(screen);

    // tekstury: plansze od razu; nagrania dopiero na żądanie (load) – zanim kamera dojedzie do sekcji
    const textures = items.map((it, i) => placeholderTexture(it.title, i));
    let loading = false;
    function load() {
        if (loading) return;
        loading = true;
        items.forEach((it, i) => {
            if (it.video) videoTexture(it.video).then(({ tex }) => {
                tex.anisotropy = aniso;
                textures[i] = tex;
                if (current === i) { screenMat.uniforms.tMap.value = tex; screenMat.uniforms.uDecMap.value = 1; }
            }).catch(() => {});
        });
    }
    let current = 0, aniso = 1;
    screenMat.uniforms.tMap.value = textures[0];
    screenMat.uniforms.tPrev.value = textures[0];

    let warp = 0, mix = 1;
    function show(i) {
        if (i === current || !textures[i]) return;
        screenMat.uniforms.tPrev.value = textures[current];
        screenMat.uniforms.tMap.value = textures[i];
        screenMat.uniforms.uDecPrev.value = textures[current].isVideoTexture ? 1 : 0;
        screenMat.uniforms.uDecMap.value = textures[i].isVideoTexture ? 1 : 0;
        current = i;
        mix = 0;
        warp = 1;
    }

    return {
        group,
        show,
        load,
        /* obraz omija mapowanie tonów w złożeniu (liquid.js) – tylko gdy scena idzie przez ciecz */
        keepColors() { screenMat.uniforms.uAlpha.value = 0.5; },
        _mat: screenMat,
        /* ostrzejszy obraz pod kątem */
        setAnisotropy(n) { textures.forEach((t) => { t.anisotropy = n; t.needsUpdate = true; }); aniso = n; },
        meshes: [frame, screen],          // do sprawdzania, czy kursor jest nad ekranem
        get current() { return current; }, // który projekt jest teraz na ekranie
        update(t, dt) {
            shared.uTime.value = t;
            mix = Math.min(1, mix + dt * 2.2);
            warp *= Math.exp(-dt * 2.4);
            shared.uWarp.value = warp;
            screenMat.uniforms.uMix.value = mix * mix * (3 - 2 * mix);
            // powolne unoszenie się
            group.position.y = group.userData.baseY + Math.sin(t * 0.5) * 0.25;
        },
    };
}
