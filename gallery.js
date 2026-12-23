/* Próbnik (v4, sekcja 4) – walec z obrazów unoszący się w głębi.
   - kafle ułożone w kilku rzędach na walcu, wygięte po jego obwodzie,
   - przewijanie obraca walec; przy szybkim obrocie obrazy wyginają się w kierunku ruchu
     i rozszczepiają kolory na brzegach, po zatrzymaniu miękko się prostują,
   - kafel pod kursorem wysuwa się na zewnątrz i rozjaśnia, pozostałe przygasają,
   - tylna strona walca (widziana przez szpary) jest przyciemniona.
   images: tablica adresów (.jpg/.png albo .mp4 – nagranie gra w pętli na kaflu) albo obiektów
   { image, video } – kafel pokazuje statyczną miniaturę, a podgląd na pełnym ekranie odtwarza nagranie;
   brakujące uzupełniane planszami-zaślepkami. */

import * as THREE from 'three';

const PALETTE = [
    ['#2a0705', '#ff3a26'], ['#0d0d10', '#6b6f7a'], ['#1a0f08', '#ff8a48'], ['#08070a', '#3a2a48'],
    ['#140606', '#b02a1c'], ['#0b0b0b', '#e8e4dc'], ['#10080a', '#7a2c3a'], ['#0a0c0b', '#2c4a40'],
];

export function placeholderShot(i) {
    const cv = document.createElement('canvas');
    cv.width = 640; cv.height = 800;
    const g = cv.getContext('2d');
    const [a, b] = PALETTE[i % PALETTE.length];
    const gr = g.createLinearGradient(0, 0, 640, 800);
    gr.addColorStop(0, a);
    gr.addColorStop(1, b);
    g.fillStyle = gr;
    g.fillRect(0, 0, 640, 800);
    // prosty "kadr": koło albo pasy – żeby zaślepki się od siebie różniły
    g.globalAlpha = 0.35;
    g.fillStyle = '#fff';
    if (i % 3 === 0) { g.beginPath(); g.arc(320, 360, 150 + (i % 5) * 20, 0, Math.PI * 2); g.fill(); }
    else if (i % 3 === 1) { for (let k = 0; k < 6; k++) g.fillRect(0, 120 + k * 90, 640, 18 + k * 4); }
    else { g.beginPath(); g.moveTo(80, 700); g.lineTo(320, 120); g.lineTo(560, 700); g.closePath(); g.fill(); }
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.font = '400 30px Geist, system-ui, sans-serif';
    g.fillText('Shot ' + String(i + 1).padStart(2, '0'), 40, 760);
    return cv;
}

const VERT = /* glsl */`
uniform float uVel, uTime, uHover, uRadius;
varying vec2 vUv;
varying float vFacing;
void main() {
    vUv = uv;
    vec3 p = position;                  // kafel już wygięty po obwodzie walca (współrzędne grupy kafla)
    // wysunięcie na zewnątrz po najechaniu
    vec3 outward = normalize(vec3(p.x, 0.0, p.z));
    p += outward * uHover * 0.9;
    // wygięcie przy obrocie: brzegi kafla zostają w tyle za środkiem
    float edge = (uv.x - 0.5);
    p += vec3(-outward.z, 0.0, outward.x) * edge * edge * uVel * 6.0;
    p.y += sin(uv.x * 3.14159) * uVel * 0.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * outward);
    vFacing = dot(n, normalize(-mv.xyz));
    gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
uniform sampler2D tMap;
uniform float uVel, uHover, uDim, uAlpha;
varying vec2 vUv;
varying float vFacing;
void main() {
    vec2 uv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
    float ca = 0.002 + abs(uVel) * 0.12;
    vec3 c = vec3(texture2D(tMap, uv + vec2(ca, 0.0)).r, texture2D(tMap, uv).g, texture2D(tMap, uv - vec2(ca, 0.0)).b);
    // zaokrąglone rogi kafla
    vec2 q = abs(uv - 0.5) - (0.5 - 0.04);
    float rr = length(max(q, 0.0)) - 0.04;
    if (rr > 0.0) discard;
    float light = gl_FrontFacing ? mix(0.55, 1.0, smoothstep(0.0, 0.6, vFacing)) : 0.18; // tył walca ciemny
    light *= mix(1.0, 0.45, uDim) + uHover * 0.35;
    gl_FragColor = vec4(c * light, uAlpha);
    #include <colorspace_fragment>
}`;

function blankTexture() {
    const t = new THREE.DataTexture(new Uint8Array([20, 20, 22, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
}

export function createGallery({ images = [], count = 24, rows = 3, radius = 9, tileW = 3.3, gapY = 0.5, onTexture = null } = {}) {
    const group = new THREE.Group();
    const spinner = new THREE.Group();
    group.add(spinner);
    const perRow = Math.ceil(count / rows);
    const tileH = tileW * 1.25;
    const arc = tileW / radius;                         // kąt zajmowany przez kafel
    const shared = { uVel: { value: 0 }, uTime: { value: 0 }, uRadius: { value: radius }, uAlpha: { value: 1 } };
    const tiles = [];
    const loader = new THREE.TextureLoader();
    const bitmapLoader = typeof createImageBitmap === 'function' ? new THREE.ImageBitmapLoader() : null;
    // telefon: kafle w połowie rozdzielczości (600×750) – 4× mniej pamięci; pełne 1200×1500 ×24
    // (z mipmapami ~230 MB na karcie) potrafiło przy szybkim przewijaniu zamknąć kartę w Safari na iOS
    const SMALL = matchMedia('(pointer: coarse), (max-width: 720px)').matches;
    if (bitmapLoader) bitmapLoader.setOptions(SMALL
        ? { imageOrientation: 'flipY', resizeWidth: 600, resizeHeight: 750, resizeQuality: 'high' }
        : { imageOrientation: 'flipY' });
    // dekodowanie najwyżej dwóch obrazów naraz (wcześniej 24 jednocześnie = skok pamięci)
    const decodes = [];
    let decoding = 0;
    const nextDecode = () => {
        while (decoding < 2 && decodes.length) {
            decoding++;
            decodes.shift()(() => { decoding--; nextDecode(); });
        }
    };
    const queueDecode = (job) => { decodes.push(job); nextDecode(); };
    // kolejka wysyłek do karty graficznej: jedna na wolną chwilę (requestIdleCallback),
    // najpóźniej po 2 s czekania; bez tej funkcji (Safari) co 60 ms
    const uploads = [];
    let pumping = false;
    const idle = window.requestIdleCallback
        ? (cb) => requestIdleCallback(cb, { timeout: 2000 })
        : (cb) => setTimeout(() => cb({ timeRemaining: () => 10, didTimeout: false }), 60);
    const pump = () => {
        if (!uploads.length) { pumping = false; return; }
        idle((dl) => {
            if (dl.didTimeout || dl.timeRemaining() >= 8) uploads.shift()();
            pump();
        });
    };
    const queueUpload = (job) => { uploads.push(job); if (!pumping) { pumping = true; pump(); } };
    let hovered = -1;

    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / perRow), col = i % perRow;
        const a0 = (col / perRow) * Math.PI * 2 + row * 0.35;  // rzędy przesunięte względem siebie
        const y = (row - (rows - 1) / 2) * (tileH + gapY);
        // kafel wygięty po walcu: siatka 16×1, każdy wierzchołek na łuku
        const geo = new THREE.PlaneGeometry(tileW, tileH, 16, 1);
        const pos = geo.attributes.position;
        for (let k = 0; k < pos.count; k++) {
            const ang = a0 + (pos.getX(k) / tileW) * arc;
            pos.setXYZ(k, Math.sin(ang) * radius, pos.getY(k) + y, Math.cos(ang) * radius);
        }
        geo.computeBoundingSphere();
        const entry = images[i];
        const src = entry && typeof entry === 'object' ? entry.image : entry;
        const clip = entry && typeof entry === 'object' ? entry.video || null : null;
        const isVideo = !!src && /\.(mp4|webm|mov)(\?|$)/i.test(src);
        let video = null, tex;
        if (isVideo) {
            // plik w całości (Blob) – pętla działa także na prostym serwerze bez zapytań Range
            video = document.createElement('video');
            video.muted = true; video.loop = true; video.playsInline = true;
            tex = new THREE.VideoTexture(video);
            tex.generateMipmaps = true;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
        } else {
            // obraz doczytywany dopiero przed sekcją (load()); do tego czasu ciemny kafel 1×1
            tex = src ? blankTexture() : new THREE.CanvasTexture(placeholderShot(i));
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.ShaderMaterial({
            vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
            uniforms: { ...shared, tMap: { value: tex }, uHover: { value: 0 }, uDim: { value: 0 } },
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.userData.index = i;
        spinner.add(mesh);
        tiles.push({ mesh, mat, src, clip, video, hover: 0, dim: 0, canvas: src ? null : tex.image });
    }

    let loaded = false;
    return {
        group,
        /* wczytuje obrazy i nagrania kafli – wołane, gdy sekcja zbliża się do ekranu,
           żeby nie obciążały startu strony */
        load() {
            if (loaded) return;
            loaded = true;
            for (const tile of tiles) {
                if (!tile.src) continue;
                if (tile.video) {
                    const v = tile.video, src = tile.src;
                    fetch(src).then((r) => r.blob()).then((b) => { v.src = URL.createObjectURL(b); }).catch(() => { v.src = src; });
                } else {
                    const apply = (t) => {
                        t.colorSpace = THREE.SRGBColorSpace;
                        // do karty graficznej pojedynczo i tylko w wolnej chwili przeglądarki – inaczej
                        // 24 obrazy szły naraz i przewijanie gubiło klatki
                        queueUpload(() => {
                            if (onTexture) onTexture(t);
                            const old = tile.mat.uniforms.tMap.value;
                            tile.mat.uniforms.tMap.value = t;
                            old.dispose();
                        });
                    };
                    if (bitmapLoader) {
                        // dekodowanie poza głównym wątkiem; obraz odwrócony już przy dekodowaniu (flipY)
                        queueDecode((done) => bitmapLoader.load(tile.src, (bmp) => {
                            const t = new THREE.Texture(bmp);
                            t.flipY = false;
                            t.needsUpdate = true;
                            // po wysłaniu na kartę zdekodowany obraz nie jest już potrzebny – zwolnij pamięć
                            t.onUpdate = () => { if (bmp.close) bmp.close(); };
                            apply(t);
                            done();
                        }, undefined, () => { loader.load(tile.src, apply); done(); }));
                    } else {
                        loader.load(tile.src, apply);
                    }
                }
            }
        },
        meshes: tiles.map((t) => t.mesh),
        count,
        /* adres obrazu do podglądu (prawdziwy plik albo zaślepka jako data URL) */
        imageUrl(i) { const t = tiles[i]; return t.src || t.canvas.toDataURL('image/jpeg', 0.9); },
        /* czy kafel to nagranie (podgląd pokazuje wtedy wideo zamiast obrazu) */
        isVideo(i) { return !!(tiles[i].clip || tiles[i].video); },
        /* adres nagrania do podglądu (osobne nagranie albo to, które gra na kaflu) */
        videoUrl(i) { return tiles[i].clip || tiles[i].src; },
        setHover(i) { hovered = i; },
        /* obrazy omijają mapowanie tonów w złożeniu (liquid.js) */
        keepColors() { shared.uAlpha.value = 0.5; },
        /* rot: obrót walca [rad], vel: prędkość obrotu (do wygięcia), t, dt */
        update(rot, vel, t, dt) {
            spinner.rotation.y = rot;
            shared.uTime.value = t;
            shared.uVel.value += (THREE.MathUtils.clamp(vel, -1, 1) - shared.uVel.value) * Math.min(1, dt * 6);
            // nagrania grają tylko, gdy walec jest w scenie (poza nią nie są dekodowane)
            const live = group.visible;
            for (const tile of tiles) {
                if (tile.video && tile.video.src) {
                    if (live && tile.video.paused) tile.video.play().catch(() => {});
                    else if (!live && !tile.video.paused) tile.video.pause();
                }
                const on = tile.mesh.userData.index === hovered;
                tile.hover += ((on ? 1 : 0) - tile.hover) * Math.min(1, dt * 8);
                tile.dim += ((hovered >= 0 && !on ? 1 : 0) - tile.dim) * Math.min(1, dt * 6);
                tile.mat.uniforms.uHover.value = tile.hover;
                tile.mat.uniforms.uDim.value = tile.dim;
            }
        },
    };
}
