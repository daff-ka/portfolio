import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { setupSmoke } from './fluid.js';
import { createLiquid, createPointer } from './liquid.js?v=2';
import { createThread, THREAD } from './thread.js';
import { createOcean } from './ocean.js';
import { createSygnet } from './sygnet.js?v=2';
import { createBust } from './bust.js';
import { createIsland } from './terrain.js?v=6';
import { createWorkScreen } from './workscreen.js?v=5';
import { createGallery } from './gallery.js?v=6';
import { createCrystal, obsidianMaterial } from './crystal.js';

// Przerwa dla przeglądarki między ciężkimi krokami budowy sceny: zamiast jednego długiego zadania
// (słaby telefon "zamarzał" na ponad pół sekundy) kilka krótszych. Strona stoi wtedy pod loaderem.
const yieldToMain = () => (globalThis.scheduler && scheduler.yield ? scheduler.yield() : new Promise((r) => setTimeout(r, 0)));

/* ------------------------------------------------------------------ */
/* Ustawienia                                                          */
/* ------------------------------------------------------------------ */

const CONFIG = {
    // "macbook pro M3 16 inch 2024" — jackbaeten, CC BY 4.0 (sketchfab.com/3d-models/8e34fc2b303144f78490007d91ff57c4)
    model: 'models/macbook-pro-m3-16.glb',
    screen: 'img/screens/heuristika.jpg?v=2',      // klatka wideo z 3,0 s (pełne hero) — zapas, obraz na czas lotu kamery i okładka w v3
    video: 'img/screens/heuristika-laptop.mp4',    // nagranie strony 1784×1158, 60 fps, ~30 s w pętli; zaczyna się od ładowania z trójkątem (ekran laptopa)
    scale: 0.25,                               // model jest w cm → 35,5 cm ≈ 8,9 j.

    // Zawias klapy w lokalnym układzie modelu (cm) i kąty otwarcia
    // (oś wyliczona tak, żeby zamknięta klapa leżała dokładnie nad korpusem, ekranem na blacie)
    hinge: { y: -12.05, z: 0.16, closed: 1.92, open: 0.0 },

    screenBrightness: 0.92,                    // < 1, żeby biel strony nie "przepalała"
    intro: { delay: 350, duration: 2300 },     // ms
};

// Warianty sceny — wybierane przez <header class="hero" data-variant="...">
const VARIANTS = {
    // v1: laptop na krawędzi ogromnego betonowego bloku, kamera nisko
    plinth: {
        exposure: 1.5,
        env: 0.16,
        // Blok obrócony narożnikiem do kamery, celowo ogromny — wychodzi poza ekran.
        block: { w: 160, h: 60, d: 160, radius: 0.08, yaw: Math.PI / 4, cornerZ: 3 },
        laptop: { x: 1.6, y: 0, z: 0.6, yaw: 0.38 },
        // Reflektor z przesłoną; goboAngle = nachylenie smugi światła
        light: { position: [-20, 15, 32], target: [1.5, -2, 1], angle: 0.34, intensity: 11, goboAngle: -0.55, penumbra: 0.35 },
        rim: 1.4,
        camera: { lookAt: [0, 2.6, 0], elevation: -0.045, azimuth: 0, fitWide: 20, fitNarrow: 10.5, minDist: 30, offsetY: 0.02, offsetYPhone: 0.13 },
    },
    // v2: laptop na czarnym podłożu z okrągłych prętów, kamera z góry
    rods: {
        exposure: 1.1,
        env: 0.07,
        rods: { radius: 0.13, gap: 0.05, length: 220, span: 220, yaw: 0.55, color: 0x0b0b0c },
        laptop: { x: 0, y: 0.26, z: 0, yaw: 0.62 },
        light: { position: [16, 36, -14], target: [-1, 0, 2], angle: 0.5, intensity: 6, goboAngle: 0.75, penumbra: 0.6, band: 'narrow' },
        rim: 0.35,
        camera: { lookAt: [0, 1.6, 0.6], elevation: 0.66, azimuth: -0.28, fitWide: 25, fitNarrow: 14, minDist: 40, offsetY: 0.07, offsetYPhone: 0.17 },
        split: true,
    },
    // v3: jak v2 (okrągłe pręty), ale z wielką nazwą u góry i przewijaniem do ekranu;
    // laptop niżej, żeby nie wchodził na nazwę i nawigację
    slats: {
        exposure: 1.1,
        env: 0.07,
        rods: { radius: 0.13, gap: 0.05, length: 220, span: 220, yaw: 0.55, color: 0x0b0b0c },
        laptop: { x: 0, y: 0.26, z: 0, yaw: 0.62 },
        light: { position: [16, 36, -14], target: [-1, 0, 2], angle: 0.5, intensity: 6, goboAngle: 0.75, penumbra: 0.6, band: 'narrow' },
        rim: 0.35,
        camera: { lookAt: [0, 1.6, 0.6], elevation: 0.66, azimuth: -0.28, fitWide: 25, fitNarrow: 14, minDist: 40, offsetY: 0.151, offsetYPhone: 0.17 }, // środek laptopa w połowie między CTA a logotypami
        split: true,
    },
    // v4: dno oceanu zamiast prętów (ocean.js); kamera i światło jak w v2
    ocean: {
        exposure: 1.1,
        env: 0.1,
        ocean: true,
        laptop: { x: 0, y: 0.02, z: 0, yaw: 0.62 },
        light: { position: [16, 36, -14], target: [-1, 0, 2], angle: 0.5, intensity: 6, goboAngle: 0.75, penumbra: 0.6, band: 'narrow' },
        rim: 0.35,
        camera: { lookAt: [0, 1.6, 0.6], elevation: 0.66, azimuth: -0.28, fitWide: 25, fitNarrow: 14, minDist: 40, offsetY: 0.07, offsetYPhone: -0.04 }, // telefon: tekst na dole, scena wyżej
        split: true,
    },
};

const hero = document.querySelector('.hero');
const V = VARIANTS[hero.dataset.variant] || VARIANTS.plinth;

/* Menu: przycisk otwiera panel; zamyka × , Esc albo klik obok */
{
    const btn = document.querySelector('.hero__menu-btn');
    const menu = document.getElementById('menu');
    if (btn && menu) {
        const setOpen = (open) => {
            btn.setAttribute('aria-expanded', String(open));
            btn.setAttribute('aria-label', tr(open ? 'menu.close' : 'menu.open'));
            document.documentElement.style.overflow = open ? 'hidden' : ''; // strona pod menu stoi
            document.documentElement.classList.toggle('menu-open', open); // pokazuje ustawienia w menu (telefon)
            if (open) {
                menu.hidden = false;
                requestAnimationFrame(() => requestAnimationFrame(() => menu.classList.add('is-open')));
                menu.querySelector('a').focus({ preventScroll: true });
            } else {
                menu.classList.remove('is-open');
                setTimeout(() => { if (!menu.classList.contains('is-open')) menu.hidden = true; }, 280);
                btn.focus({ preventScroll: true });
            }
        };
        // ten sam przycisk otwiera i zamyka (kreski zamieniają się w ×)
        btn.addEventListener('click', () => setOpen(btn.getAttribute('aria-expanded') !== 'true'));
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('is-open')) setOpen(false); });
        document.addEventListener('click', (e) => {
            if (menu.classList.contains('is-open') && !menu.contains(e.target) && !btn.contains(e.target)) setOpen(false);
        });
        menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    }
}


/* Sygnet kręci się przy przewijaniu. Reaguje na kółko/gładzik i dotyk, a nie tylko na
   faktyczny scroll — v1 i v2 mieszczą się w jednym ekranie i nie mają czego przewijać.
   Obrót ma bezwładność: rozpędza się z ruchem i łagodnie wyhamowuje. */
{
    const marks = document.querySelectorAll('.hero__title-mark, .hero__brand-mark');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // v4 (data-spin="off"): znak stoi w miejscu
    if (marks.length && !calm && hero.dataset.spin !== 'off') {
        let angle = 0, velocity = 0, running = false, touchY = null;
        const push = (delta) => {
            // "ciężki" sygnet: słaby rozpęd, limit prędkości 3°/klatkę
            velocity += Math.max(-40, Math.min(40, delta)) * 0.022; // stopnie na klatkę
            velocity = Math.max(-3, Math.min(3, velocity));
            if (!running) { running = true; requestAnimationFrame(spin); }
        };
        function spin() {
            angle += velocity;
            velocity *= 0.965; // wolne wyhamowanie — długi, płynny wybieg
            for (const m of marks) m.style.transform = `rotate(${angle}deg)`;
            if (Math.abs(velocity) > 0.02) requestAnimationFrame(spin);
            else running = false;
        }
        window.addEventListener('wheel', (e) => push(e.deltaY), { passive: true });
        window.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
        window.addEventListener('touchmove', (e) => {
            if (touchY === null) return;
            const y = e.touches[0].clientY;
            push(touchY - y);
            touchY = y;
        }, { passive: true });
    }
}

// tłumaczenia z i18n.js (zwykły skrypt ładowany przed tym modułem)
const tr = (key) => (window.I18N ? window.I18N.t(key) : key);

document.addEventListener('langchange', () => {
    const b = document.querySelector('.hero__menu-btn');
    if (b) b.setAttribute('aria-label', tr(b.getAttribute('aria-expanded') === 'true' ? 'menu.close' : 'menu.open'));
});

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const canvas = document.querySelector('.hero__stage');
// v4 (data-fx="liquid"): zamiast dymu ciecz, która wygina obraz sceny (liquid.js)
const LIQUID_FX = hero.dataset.fx === 'liquid' && !reduceMotion;
const smoke = LIQUID_FX ? null : setupSmoke(document.querySelector('.hero')); // dym za kursorem (fluid.js)

/* "Kreska pisania": nad nagłówkiem pojawia się pionowa kreska,
   która płynie za kursorem i trzyma się linii tekstu pod nim */
{
    const area = document.querySelector('.hero__heading'); // tylko nagłówek, bez opisu
    const fine = window.matchMedia('(pointer: fine)').matches;
    if (area && fine) {
        const caret = document.createElement('span');
        caret.className = 'text-caret';
        caret.setAttribute('aria-hidden', 'true');
        document.body.append(caret);
        const rangeAt = (x, y) => {
            if (document.caretPositionFromPoint) {
                const p = document.caretPositionFromPoint(x, y);
                if (!p) return null;
                const r = document.createRange();
                r.setStart(p.offsetNode, p.offset);
                return r;
            }
            return document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
        };
        area.addEventListener('mousemove', (e) => {
            const r = rangeAt(e.clientX, e.clientY);
            if (!r || r.startContainer.nodeType !== Node.TEXT_NODE || !area.contains(r.startContainer)) {
                caret.classList.remove('is-on');
                return;
            }
            // pozycja i wysokość z sąsiedniej litery (zwinięty zakres nie ma wymiarów)
            const node = r.startContainer, off = r.startOffset;
            const probe = document.createRange();
            if (off < node.length) { probe.setStart(node, off); probe.setEnd(node, off + 1); }
            else { probe.setStart(node, Math.max(0, off - 1)); probe.setEnd(node, off); }
            const rect = probe.getClientRects()[0];
            if (!rect) return;
            // poziomo kreska płynie za kursorem (nie skacze między litery),
            // pionowo trzyma się linii tekstu pod kursorem
            caret.style.transform = `translate(${e.clientX}px, ${rect.top}px)`;
            caret.style.height = `${rect.height}px`;
            caret.classList.add('is-on');
        });
        area.addEventListener('mouseleave', () => caret.classList.remove('is-on'));
    }
}
const status = document.querySelector('.hero__status');

/* ------------------------------------------------------------------ */
/* Renderer, scena, kamera                                             */
/* ------------------------------------------------------------------ */

// v4: na Retinie scena idzie w 1,5× (lżej), a w sekcji z projektami w pełnej rozdzielczości – nagrania muszą być ostre
const LOW_PR = 1.5;
const FULL_PR = Math.min(window.devicePixelRatio, 2);
function makeRenderer(el) {
    const r = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    // v4: na Retinie 1,5× zamiast 2× – scena 3D z efektami jest najcięższa; tekst (HTML) zostaje ostry
    r.setPixelRatio(Math.min(window.devicePixelRatio, V.ocean ? LOW_PR : 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = V.exposure;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap; // wyraźne, ostre cienie jak od reflektora
    return r;
}

function makeScene(r) {
    const sc = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    sc.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    sc.environmentIntensity = V.env; // mało światła rozproszonego = mocny kontrast
    return sc;
}

const renderer = makeRenderer(canvas);
const scene = makeScene(renderer);

// Wariant "split": drugi canvas NAD napisem, w którym rysujemy tylko laptopa.
// Dolny canvas rysuje podłoże i cień laptopa (niewidoczna kopia, która tylko rzuca cień).
let front = null;
if (V.split) {
    const el = document.createElement('canvas');
    el.className = 'hero__stage hero__stage--front';
    el.setAttribute('aria-hidden', 'true');
    canvas.after(el); // tuż nad podłożem; napisy i pasek mają wyższy z-index
    const r = makeRenderer(el);
    front = { renderer: r, scene: makeScene(r) };
}

// ciecz: osobna instancja na każdy renderer, wspólny kursor
const THREAD_FX = hero.dataset.thread !== undefined;
const liqPointer = LIQUID_FX || THREAD_FX ? createPointer(canvas) : null;
let thread = null; // laserowa nić (thread.js), powstaje po wczytaniu laptopa
// osobna scena rysowana PO scenie głównej: nić ma dokładnie kolor akcentu (bez filtra tonalnego AgX
// i bez efektu cieczy, który przepuszcza obraz przez ten filtr)
const threadScene = new THREE.Scene();
// obiekty, za którymi laser ma się chować: dostają dodatkową warstwę i są rysowane do bufora głębi przed nicią
const OCCLUDE_LAYER = 3;
const occluders = [];
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
function addOccluder(obj) {
    obj.traverse((o) => { if (o.isMesh) o.layers.enable(OCCLUDE_LAYER); });
    occluders.push(obj);
}

// Przebieg nici w jednostkach rozmiaru laptopa (s = połowa dłuższego boku podstawy).
// Nić leży w dolnej scenie: pod napisami i za laptopem.
const THREAD_PATH = [
    [-4, 8, -14], [-2.6, 3.4, -5], [-2.3, 0.35, -1.8], [0, 0.3, -2.1],
    [1.9, 0.35, -0.7], [2.3, 0.3, 1.5], [4.2, 1.6, 2.8], [9, 5, 2],
];

function buildThread(holder) {
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const u = Math.max(size.x, size.z) / 2;
    const path = V.ocean ? THREAD_PATH.slice(0, -1) : THREAD_PATH; // v4: zamiast wyjścia w prawo – dalej, do znaku
    const pts = path.map(([x, y, z]) => new THREE.Vector3(c.x + x * u, V.laptop.y + y * u, c.z + z * u));
    if (V.ocean) {
        const T = TOUR.target;
        pts.push(
            new THREE.Vector3(13, -1, -8),
            new THREE.Vector3(10, -14, -30),
            new THREE.Vector3(-14, -30, -70), // zjazd po drugiej stronie niż kamera – nie przecina kadru
            new THREE.Vector3(-30, -46, -118), // daleko z lewej, za znakiem
            new THREE.Vector3(T.x - 9, T.y - 1, T.z - 7), // wejście w pętlę od tyłu
            new THREE.Vector3(T.x + 6, T.y - 1.5, T.z + 3),
            new THREE.Vector3(T.x + 1, T.y + 5.5, T.z + 2),
            new THREE.Vector3(T.x - 5.5, T.y + 0.5, T.z + 2.5),
            new THREE.Vector3(T.x - 2, T.y - 4.5, T.z + 3.5),
            // dalej w głąb: od znaku do wyspy z pracami (sekcja 3), pętla wokół ramy i wyjście
            new THREE.Vector3(T.x + 6, T.y - 10, T.z - 14),
            new THREE.Vector3(T.x + 14, T.y - 30, T.z - 44),
            // pętla za ramą (od strony przeciwnej do kamery) – obiega ją jak poświata, nie zasłania ekranu
            new THREE.Vector3(TOUR.target3.x - 13, TOUR.target3.y + 3, TOUR.target3.z - 9),
            new THREE.Vector3(TOUR.target3.x - 5, TOUR.target3.y + 14, TOUR.target3.z - 9),
            new THREE.Vector3(TOUR.target3.x + 6, TOUR.target3.y + 8, TOUR.target3.z - 12),
            new THREE.Vector3(TOUR.target3.x - 1, TOUR.target3.y - 1, TOUR.target3.z - 11),
            new THREE.Vector3(TOUR.target3.x - 22, TOUR.target3.y - 24, TOUR.target3.z - 52),
            // sekcja 4: laser owija walec jedną pętlą, potem ucieka w głąb
            ...Array.from({ length: 9 }, (_, i) => {
                // pochylony pierścień: z przodu niżej, z tyłu wyżej – z boku czyta się jako pętla, nie płaski szpic
                const a = -0.6 + (i / 8) * Math.PI * 2, r = 12.5;
                return new THREE.Vector3(TOUR.target4.x + Math.sin(a) * r, TOUR.target4.y + 1 - Math.cos(a) * 5 - (i / 8) * 2, TOUR.target4.z + Math.cos(a) * r);
            }),
            new THREE.Vector3(TOUR.target4.x - 14, TOUR.target4.y - 20, TOUR.target4.z - 26),
        );
    }
    thread = createThread(pts);
    // koniec odcinka sekcji 1 (ostatni punkt przy laptopie) – dalej nić rysuje się przy przewijaniu
    thread.s1 = V.ocean ? thread.nearestS(pts[path.length - 1]) : 1;
    // koniec odcinka sekcji 2 (ostatni punkt pętli wokół znaku) – dalej nić rysuje się w drugim nurkowaniu
    thread.s2 = V.ocean ? thread.nearestS(new THREE.Vector3(TOUR.target.x - 2, TOUR.target.y - 4.5, TOUR.target.z + 3.5)) : 1;
    // koniec odcinka sekcji 3 (wyjście za ramą) – dalej nić rysuje się w dojeździe do Próbnika
    thread.s3 = V.ocean ? thread.nearestS(new THREE.Vector3(TOUR.target3.x - 22, TOUR.target3.y - 24, TOUR.target3.z - 52)) : 1;
    threadScene.add(thread.group);
}
const LENS_CA = V.ocean ? 0.014 : 0; // v4: rozszczepienie kolorów w rogach kadru
const liquidBack = LIQUID_FX ? createLiquid(renderer, { ca: LENS_CA }) : null;
const liquidFront = LIQUID_FX && front ? createLiquid(front.renderer, { ca: LENS_CA }) : null;
let lastFrame = performance.now();

const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 300);
const lookAt = new THREE.Vector3(...V.camera.lookAt);

const rig = new THREE.Group();
scene.add(rig);

/* ------------------------------------------------------------------ */
/* Światło — "dramatic": jeden reflektor z przesłoną (gobo)            */
/* ------------------------------------------------------------------ */

// Wzór rzucany przez reflektor: ukośna smuga światła z miękkimi brzegami,
// reszta w cieniu — jak światło wpadające przez szczelinę
function goboTexture() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.translate(size / 2, size / 2);
    g.rotate(V.light.goboAngle);
    const band = g.createLinearGradient(-size / 2, 0, size / 2, 0);
    const stops = V.light.band === 'narrow'
        ? [[0, '#000'], [0.40, '#000'], [0.50, '#fff'], [0.58, '#fff'], [0.70, '#000'], [1, '#000']]
        : [[0, '#000'], [0.22, '#000'], [0.34, '#fff'], [0.70, '#fff'], [0.80, '#000'], [1, '#000']];
    for (const [o, c] of stops) band.addColorStop(o, c);
    g.fillStyle = band;
    g.fillRect(-size, -size, size * 2, size * 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

const gobo = goboTexture();

// Pomarańczowe światło z prawego górnego rogu (wariant 1) — domyślnie zgaszone,
// zapala się płynnie, gdy kursor (albo fokus) jest na przycisku CTA, i powoli gaśnie
const ACCENT = { dark: V.block ? 3 : 2.2, pos: [24, 22, -20], target: [7, 0, -7], angle: 0.42 };
const glow = { level: 0, target: 0, base: ACCENT.dark };
{
    const cta = document.querySelector('.hero__talk');
    // v4 (data-cta-glow="off"): CTA jest neutralny, więc nie zapala pomarańczowego światła w scenie
    if (cta && hero.dataset.ctaGlow !== 'off') {
        const on = () => { glow.target = 1; };
        const off = () => { glow.target = 0; };
        cta.addEventListener('mouseenter', on);
        cta.addEventListener('mouseleave', off);
        cta.addEventListener('focus', on);
        cta.addEventListener('blur', off);
    }
}

function updateGlow() {
    const d = glow.target - glow.level;
    if (Math.abs(d) < 0.001) return;
    glow.level += d * (glow.target ? 0.1 : 0.065); // ok. 0,4 s zapalanie / 0,6 s gaśnięcie — jak poświata w CSS
    for (const a of themed.accents) a.intensity = glow.base * glow.level;
}

// elementy sceny, które zmieniają się z motywem (jasny / ciemny)
const themed = { keys: [], rims: [], accents: [], scenes: [], renderers: [], rodMat: null, floorMat: null, blockMat: null };

function addLights(sc) {
    const key = new THREE.SpotLight(0xfffaf2, V.light.intensity);
    themed.keys.push(key);
    key.position.set(...V.light.position);
    key.angle = V.light.angle;
    key.penumbra = V.light.penumbra;
    key.decay = 0;
    key.map = gobo;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 90;
    key.shadow.bias = -0.0002;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    key.target.position.set(...V.light.target);
    sc.add(key, key.target);

    // Punktowe doświetlenie w kolorze akcentu z prawego górnego rogu kadru (za kadrem,
    // wysoko, z tyłu): ciepłe refleksy na krawędziach laptopa i grzbietach prętów. Bez cieni.
    const accent = new THREE.SpotLight(0xff4f1a, 0); // zgaszone — patrz updateGlow()
    accent.position.set(...ACCENT.pos);
    accent.angle = ACCENT.angle;    // wąski stożek — plama światła z prawej, nie cała scena
    accent.penumbra = 1;
    accent.decay = 0;
    accent.target.position.set(...ACCENT.target);
    sc.add(accent, accent.target);
    themed.accents.push(accent);

    // Słabe kontrowe światło — tylko żeby odciąć krawędzie laptopa od ciemnego tła
    const rim = new THREE.DirectionalLight(0xffffff, V.rim);
    themed.rims.push(rim);
    rim.position.set(10, 8, -12);
    sc.add(rim);
}

addLights(scene);
if (front) addLights(front.scene);
themed.scenes.push(scene);
themed.renderers.push(renderer);
if (front) { themed.scenes.push(front.scene); themed.renderers.push(front.renderer); }

/* ------------------------------------------------------------------ */
/* Podłoże                                                             */
/* ------------------------------------------------------------------ */

const texLoader = new THREE.TextureLoader();

function stoneTexture(path, srgb = false) {
    const t = texLoader.load(path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// UV rzutem prostopadłościennym — tekstura ma tę samą skalę na każdej ścianie
function boxProjectUVs(geo, size) {
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
        const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), nz = Math.abs(nrm.getZ(i));
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (ny >= nx && ny >= nz) uv.setXY(i, x / size + 0.5, z / size + 0.5);
        else if (nx >= nz) uv.setXY(i, z / size + 0.31, y / size + 0.5);
        else uv.setXY(i, x / size + 0.17, y / size + 0.5);
    }
    uv.needsUpdate = true;
    return geo;
}

// v1: surowy betonowy blok (Poly Haven: Concrete Floor Worn 001, CC0)
function buildPlinth({ w, h, d, radius, yaw, cornerZ }) {
    const block = new THREE.Mesh(
        boxProjectUVs(new RoundedBoxGeometry(w, h, d, 2, radius), 11),
        themed.blockMat = new THREE.MeshStandardMaterial({
            map: stoneTexture('img/concrete/color.webp', true),
            normalMap: stoneTexture('img/concrete/normal.webp'),
            roughnessMap: stoneTexture('img/concrete/roughness.webp'),
            normalScale: new THREE.Vector2(1.2, 1.2), // wyraźne pory i rysy w ostrym świetle
            color: 0xd8d8d6,
            roughness: 1,
            metalness: 0,
        })
    );
    block.position.y = -h / 2;                      // górna ściana = y 0
    block.position.z = cornerZ - w / Math.SQRT2;    // przedni narożnik w cornerZ
    block.rotation.y = yaw;
    block.castShadow = true;
    block.receiveShadow = true;
    return block;
}

// v2: czarne podłoże z gęsto ułożonych, równoległych prętów (jeden InstancedMesh)
function buildRods({ radius, gap, length, span, yaw, color }) {
    const step = radius * 2 + gap;
    const count = Math.ceil(span / step);
    const geo = new THREE.CylinderGeometry(radius, radius, length, 18, 1, true);
    geo.rotateZ(Math.PI / 2); // oś pręta wzdłuż X
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.15 });
    themed.rodMat = mat;
    const rods = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
        m.makeTranslation(0, radius, (i - count / 2) * step);
        rods.setMatrixAt(i, m);
    }
    rods.receiveShadow = true;
    const group = new THREE.Group();
    group.add(rods);
    // ciemne dno pod prętami, żeby w szczelinach nie prześwitywało tło
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(length, span),
        (themed.floorMat = new THREE.MeshBasicMaterial({ color: 0x030303 }))
    );
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    group.rotation.y = yaw;
    return group;
}

// v3: czarne podłoże z listew o przekroju "piły": płaski, ciemny wierzch,
// skośna krawędź, która łapie światło jako wąski jasny pas, i rowek (jeden InstancedMesh)
function buildSlats({ slatCm, gapCm, heightCm, top, length, span, yaw, color }) {
    const slat = slatCm * CONFIG.scale;              // cm → jednostki sceny
    const pitch = (slatCm + gapCm) * CONFIG.scale;
    const height = heightCm * CONFIG.scale;
    const count = Math.ceil(span / pitch);
    // przekrój listwy w płaszczyźnie (poprzek, wysokość)
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, height);                         // stroma ścianka
    shape.lineTo(slat * top, height);                // płaski wierzch
    shape.lineTo(slat, 0);                           // skos łapiący światło
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);                        // wytłoczenie wzdłuż osi X
    geo.translate(-length / 2, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 });
    const slats = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
        m.makeTranslation(0, 0, (i - count / 2) * pitch);
        slats.setMatrixAt(i, m);
    }
    slats.receiveShadow = true;
    const group = new THREE.Group();
    group.add(slats);
    // czarne dno rowków
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(length, span),
        new THREE.MeshBasicMaterial({ color: 0x020202 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.001;
    group.add(floor);
    group.rotation.y = yaw;
    return group;
}

let ocean = null;
let sygnet = null;
const islands = [];
const tourOnly = []; // obiekty widoczne tylko w drodze do sekcji 2 i w niej
let workScreen = null;
let gallery = null;
// otwarty podgląd z Próbnika: scena pod rozmytym tłem stoi (backdrop-filter na animowanym WebGL
// potrafił migać, a rozmytego tła i tak nie widać w ruchu)
let sceneFrozen = false;
// obrazy Próbnika wczytujemy dopiero, gdy czytelnik zbliża się do sekcji z pracami –
// start strony nie czeka na ~2 MB grafik
let galleryWanted = false;
{
    const near = document.getElementById('prace');
    const want = () => { galleryWanted = true; if (gallery) gallery.load(); };
    if (near && 'IntersectionObserver' in window) {
        const io = new IntersectionObserver((es) => {
            if (es.some((e) => e.isIntersecting)) { io.disconnect(); want(); }
        }, { rootMargin: '150% 0px 150% 0px' });
        io.observe(near);
    } else want();
}
let crystal = null, crystalThread = null;
const tourOnly5 = []; // obiekty sceny 5 (kontakt)
const tourOnly4 = []; // obiekty sceny 4 (Próbnik)
// Próbnik: lista obrazów z img/playground/ (np. 'img/playground/01.webp'); puste = zaślepki
const PLAYGROUND_IMAGES = [
    'img/playground/02.webp',
    'img/playground/14.webp',
    'img/playground/12.webp',
    'img/playground/31.webp',
    'img/playground/25.webp',
    'img/playground/09.webp',
    { image: 'img/playground/20.webp', video: 'img/playground/20.mp4' }, // miniatura na walcu, nagranie w podglądzie
    'img/playground/16.webp',
    'img/playground/35.webp',
    'img/playground/10.webp',
    'img/playground/29.webp',
    'img/playground/23.webp',
    { image: 'img/playground/07.webp', video: 'img/playground/07.mp4' },
    'img/playground/30.webp',
    'img/playground/08.webp',
    'img/playground/33.webp',
    { image: 'img/playground/21.webp', video: 'img/playground/21.mp4' },
    'img/playground/17.webp',
    { image: 'img/playground/39.webp', video: 'img/playground/36.mp4' },
    'img/playground/26.webp',
    { image: 'img/playground/19.webp', video: 'img/playground/19.mp4' },
    'img/playground/27.webp',
    'img/playground/18.webp',
    { image: 'img/playground/22.webp', video: 'img/playground/22.mp4' },
]; // oryginały w img/shots; kolejne prace: plik 4:5 (np. 1200×1500 jpg, nagranie 1080×1350 mp4 + miniatura) dopisać tutaj
const tourOnly3 = []; // obiekty sceny 3 – widoczne w drugim nurkowaniu i w sekcji 3
let stars = null;
/* tło głębi: czerń z ciemnoczerwoną poświatą za obiektem (to samo co wcześniej w CSS) */
/* Przygotowanie z góry: shadery wszystkich materiałów i tekstury (także obiektów ukrytych do czasu
   dopłynięcia – wyspy 2 i 3, znak, ekran z pracami). Bez tego przeglądarka robi to przy pierwszym
   pokazaniu obiektu i przy szybkim przewijaniu (także w tył) modele pojawiają się z opóźnieniem. */
async function prewarmScene() {
    // na czas przygotowania pętla nie rysuje: ukryte obiekty są chwilowo widoczne (inaczej kompilacja
    // by ich nie objęła), więc każda klatka rysowałaby cały świat naraz. Ekran zasłania loader.
    prewarming = true;
    const hidden = [];
    // tekstury: wysyłka do karty graficznej po kilka naraz, z przerwami (zamiast jednego długiego zadania)
    const seen = new Set();
    const queue = [];
    scene.traverse((o) => {
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of mats) {
            for (const k of ['map', 'bumpMap', 'roughnessMap', 'normalMap', 'emissiveMap', 'envMap']) {
                const t = m[k];
                if (t && t.isTexture && !seen.has(t)) { seen.add(t); queue.push(t); }
            }
            for (const u of Object.values(m.uniforms || {})) {
                const t = u && u.value;
                if (t && t.isTexture && !t.isVideoTexture && !seen.has(t)) { seen.add(t); queue.push(t); }
            }
        }
    });
    for (let i = 0; i < queue.length; i++) {
        renderer.initTexture(queue[i]);
        if (i % 3 === 2) await yieldToMain();
    }
    await yieldToMain();
    scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const jobs = [renderer.compileAsync(scene, camera), renderer.compileAsync(threadScene, camera)];
    if (front) jobs.push(front.renderer.compileAsync(front.scene, camera));
    await Promise.all(jobs).catch(() => {});
    for (const o of hidden) o.visible = false;
    prewarming = false;
}
let prewarming = false;

/* Pokazuje albo ukrywa obiekt sceny. Światła w środku zostają włączone, tylko gasną do zera:
   stała liczba świateł oznacza, że shadery nie przebudowują się przy wejściu w kolejną sekcję
   (przebudowa wszystkich materiałów naraz dawała przycięcie przy przewijaniu). */
function show(o, on) {
    if (o.isLight) {
        if (!on) {
            if (!o.userData.off) { o.userData.base = o.intensity; o.userData.off = true; }
            o.intensity = 0;
        } else if (o.userData.off) {
            o.intensity = o.userData.base;
            o.userData.off = false;
        }
        return;
    }
    if (o.userData.hasLight === undefined) {
        let f = false;
        o.traverse((x) => { if (x.isLight) f = true; });
        o.userData.hasLight = f;
    }
    if (!o.userData.hasLight) { o.visible = on; return; }
    o.visible = true;
    for (const c of o.children) show(c, on);
}
/* bryła widzenia kamery – do sprawdzania, czy wyspa albo laptop są w kadrze */
const _frustum = new THREE.Frustum(), _cullM = new THREE.Matrix4(), _cullS = new THREE.Sphere();
function updateFrustum() {
    camera.updateMatrixWorld();
    _cullM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_cullM);
}
let laptopSphere = null; // kula obejmująca laptopa (z zapasem na otwartą klapę)
let frontOn = true;

/* postęp trzeciego nurkowania (do walca): półtora ekranu od ekranu przed kotwicą Próbnika */
function dive4(Y, H) {
    const P = document.getElementById('probnik')?.offsetTop ?? 1e9;
    return clamp01((Y - (P - H)) / (H * 1.5));
}

function makeDeepBackground() {
    const W = 1024, H = 640, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#010101';
    g.fillRect(0, 0, W, H);
    const glow = (x, y, rx, ry, a) => {
        g.save();
        g.translate(x * W, y * H);
        g.scale(rx * W, ry * H);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, `rgba(120, 12, 8, ${a})`);
        gr.addColorStop(0.7, 'rgba(120, 12, 8, 0)');
        g.fillStyle = gr;
        g.fillRect(-1, -1, 2, 2);
        g.restore();
    };
    // tylko bardzo słaba poświata u góry – plama za obiektem (stała na ekranie) wyglądała jak błąd
    glow(0.5, -0.2, 0.9, 0.55, 0.05);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}
function makeStars(count = 2600, radius = 190) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), seed = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
        // równomiernie na sferze
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        pos.set([Math.cos(a) * r * radius, u * radius, Math.sin(a) * r * radius], i * 3);
        // większość biaława; rzadkie barwne punkty (czerwień, zieleń, chłodny błękit)
        const k = Math.random();
        if (k < 0.06) c.setRGB(1, 0.35, 0.3); else if (k < 0.11) c.setRGB(0.45, 1, 0.55);
        else if (k < 0.14) c.setRGB(0.6, 0.75, 1); else c.setRGB(1, 0.95, 0.9);
        c.multiplyScalar(0.35 + Math.pow(Math.random(), 3) * 0.9);
        col.set([c.r, c.g, c.b], i * 3);
        seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() } },
        vertexShader: `
            attribute vec3 color; attribute float aSeed;
            uniform float uTime, uPR;
            varying vec3 vC; varying float vT;
            void main() {
                vC = color;
                vT = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed * 2.4) + aSeed * 40.0); // migotanie
                gl_PointSize = (0.8 + aSeed * aSeed * 1.9) * uPR;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            varying vec3 vC; varying float vT;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float a = smoothstep(1.0, 0.2, d);
                gl_FragColor = vec4(vC * vT * a, 1.0);
            }`,
        transparent: true, depthWrite: false,
        // tylko dodaje światło – nie zmienia krycia płótna (bez ciemnych obwódek na tle CSS)
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -1;
    return pts;
}
// v4: druga sekcja to drugie miejsce w tej samej scenie – dalej i w głąb, za laptopem.
// Kamera przelatuje tam przy przewijaniu (update → "przelot"), laser łączy oba miejsca.
const TOUR = {
    target: new THREE.Vector3(-6, -58, -112), // środek znaku – daleko w głąb i w dół
    scroll: 2,                                 // nurkowanie trwa dwa ekrany przewijania
    bustYaw: 0,                                // obrót popiersia, żeby patrzyło w stronę kamery
    elevation: 0.24,                          // kamera niżej niż w sekcji 1 – patrzy prawie na wprost
    azimuth: 0.5,                             // i z prawej strony – tam, gdzie schodzi laser
    dist: 36,
    // nurkowanie: kamera schodzi przed wyspą na jej prawy bok i opada wzdłuż urwiska (poza skałą),
    // wzrok wyprzedza ją po drugiej trasie – najpierw zbocze, potem znak
    dive: [[20, 6, 12], [22, -10, -8], [18, -30, -40], [10, -48, -72]],
    look: [[8, -3, -8], [7, -20, -32], [2, -42, -72], [-3, -54, -98]],
    // sekcja 3 (prace): kolejna wyspa – dalej w głąb i niżej; drugie nurkowanie trwa też 2 ekrany
    target3: new THREE.Vector3(30, -104, -190),
    azimuth3: 0.85, elevation3: 0.1, dist3: 52,
    dive3: [[18, -66, -128], [30, -84, -150]],
    // sekcja 4 (Próbnik): walec z obrazów jeszcze głębiej, bez wyspy
    target4: new THREE.Vector3(2, -150, -285),
    azimuth4: 0.4, elevation4: 0.06, dist4: 50,
    // sekcja 5 (kontakt): kryształ na środku kadru, jeszcze niżej
    target5: new THREE.Vector3(-20, -196, -370),
    azimuth5: 0.1, elevation5: 0.04, dist5: 54,
    look3: [[4, -66, -130], [22, -90, -168]],
    glowA: [120, 12, 8],                     // poświata tła: czerwień (sekcja 1) …
    glowB: [120, 12, 8],                     // … i ta sama czerwień w sekcji 2
};
if (V.ocean) {
    ocean = createOcean({ center: new THREE.Vector3(V.laptop.x, 0, V.laptop.z), unit: 2.2, theme: document.documentElement.dataset.theme, seabed: false });
    rig.add(ocean.group);
    // sekcja 2: szklany znak (sygnet.js) unosi się nad wyspą 2; popiersie (bust.js) czeka w zapasie
    sygnet = createSygnet({ size: 7 });
    sygnet.group.position.copy(TOUR.target);
    // szkło potrzebuje czegoś do odbijania: własna mapa otoczenia (scena ma ją celowo przygaszoną)
    // gwiazda z tym samym materiałem co kryształ w sekcji 5 (obsydian)
    sygnet.mesh.material = obsidianMaterial(renderer, scene.environment);
    // telefon: mniejsza, słabsza czerwona poświata pod gwiazdą na drugiej wyspie (na małym ekranie zalewała kadr)
    if (matchMedia('(max-width: 720px)').matches) {
        sygnet.group.traverse((o) => { if (o.isLight) { o.intensity *= 0.4; o.distance *= 0.65; } });
    }
    rig.add(sygnet.group);
    // wyspa 1: kanciasta skała z płaskim szczytem pod laptopem, wokół odłamki
    // telefon: mniej włókien (mniej "trawy" w kadrze i lżejsza scena) – ok. 40% liczby z desktopu
    const GRASS_K = matchMedia('(max-width: 720px)').matches ? 0.4 : 1;
    await yieldToMain();
    const isle1 = createIsland({ radius: 13, height: 11, seed: 3, top: 0x2a2420, side: 0x0d0b0a, debris: 110, stone: 0x5a524a, grassClear: 6.5, grass: Math.round(16000 * GRASS_K), grassHeight: 1.35, crystals: 0 }); // sekcja 1: gęściej i wyżej
    isle1.group.position.set(V.laptop.x, 0, V.laptop.z);
    // wyspa 2: niżej, w głębi, porośnięta trawą; znak unosi się nad nią
    await yieldToMain();
    const isle2 = createIsland({ radius: 9, height: 8, seed: 7, top: 0x2a2420, side: 0x0d0b0a, grassClear: 2.6, debris: 110, stone: 0x5a524a, grass: Math.round(8000 * GRASS_K), crystals: 0 }); // te same ustawienia co wyspa 1
    isle2.group.position.set(TOUR.target.x, TOUR.target.y - 5.2, TOUR.target.z);
    // czerwona poświata nad wyspą 1 (laser); przy wyspie 2 światło daje znak (sygnet.js)
    const glow1 = new THREE.PointLight(0xff2a1a, 40, 26, 2);
    glow1.position.set(V.laptop.x - 2, 3.5, V.laptop.z - 3);
    // czerwone światło punktowe nisko nad wyspą 1 (jak pod gwiazdą na wyspie 2) – rozświetla szron i kamienie obok laptopa
    const pool1 = new THREE.PointLight(0xff2a1a, 220, 35, 2);
    pool1.position.set(V.laptop.x - 4, 1.4, V.laptop.z - 3.5);
    rig.add(isle1.group, isle2.group, glow1, pool1);
    // Tło rysowane w scenie (nie przez przezroczyste płótno): płótno jest nieprzezroczyste, więc światło
    // lasera, bąbli i gwiazd zawsze ma się do czego dodać. Przy przezroczystym płótnie prawdziwe GPU
    // (Chrome na Macu) pomijało piksele z samym światłem i zerowym kryciem – znikały bąble, fala i aberracja.
    renderer.setClearColor(0x010101, 1);
    scene.background = makeDeepBackground();
    // gwiazdy: daleka sfera punktów, która jedzie razem z kamerą (zawsze "w nieskończoności")
    stars = makeStars();
    scene.add(stars);
    // mgła głębi: wszystko, co dalej, rozpuszcza się w ciemnej wodzie (kolor idzie za paletą sekcji)
    scene.fog = new THREE.FogExp2(0x070202, 0.007);
    tourOnly.push(isle2.group, sygnet.group);
    // sekcja 3: osobna wyspa z ramą z pracami (workscreen.js) – kolejne miejsce w głębi
    const T3 = TOUR.target3;
    await yieldToMain();
    const isle3 = createIsland({ radius: 10, height: 9, seed: 11, top: 0x2a2420, side: 0x0d0b0a, grassClear: 3, debris: 110, stone: 0x5a524a, grass: Math.round(8000 * GRASS_K), crystals: 0, accent: true });
    // kolory projektów na wyspie (końcówki włókien, zarodniki, poświata) – w kolejności listy
    // ZAŚLEPKI: BrandShelter i Keygen FM – podać właściwe kolory marek
    // BrandShelter UKRYTY do czasu nagrania – przy powrocie: kolor 0x3d8bff na 2. miejscu (tu i w liście ekranu, i wiersz w index.html)
    const WORK_ACCENTS = [0x8f6bff /* Heuristika – fiolet ikon */, 0xd5ff00 /* Kortownia – piłka */, 0xff8a3d /* Keygen FM */];
    isle3.setAccent(WORK_ACCENTS[0]);
    isle3.group.position.set(T3.x, T3.y - 5.2, T3.z);
    islands.push(isle3);
    const glow3 = new THREE.PointLight(0xff2a1a, 60, 28, 2);
    glow3.position.set(T3.x - 2, T3.y + 1, T3.z + 3);
    workScreen = createWorkScreen([
        { title: 'Heuristika', video: 'img/screens/heuristika-work.mp4?v=4' },   // mockup nagrany ze strony (1600×1000),
        // { title: 'BrandShelter', video: 'img/screens/brandshelter-work.mp4' },   // ukryty do czasu nagrania
        { title: 'Kortownia', video: 'img/screens/kortownia-work.mp4?v=4' },
        { title: 'Keygen FM', video: 'img/screens/keygen-work.mp4?v=3' },
    ]); // ZAŚLEPKI: BrandShelter na razie bez nagrania – dodać video: 'img/screens/….mp4'
    // rama unosi się wysoko nad wyspą – główny obiekt sceny, zwrócona prawie na wprost kamery sekcji 3
    workScreen.group.position.set(T3.x, T3.y + 6.5, T3.z);
    workScreen.group.userData.baseY = workScreen.group.position.y;
    workScreen.group.scale.setScalar(1.6);
    workScreen.setAnisotropy(renderer.capabilities.getMaxAnisotropy());
    if (liquidBack) workScreen.keepColors();
    if (location.search.includes('debug')) { window.__ws = workScreen; window.__cam = camera; } // TYMCZASOWE: diagnostyka
    workScreen.group.rotation.set(-0.04, TOUR.azimuth3 - 0.18, 0.03);
    rig.add(isle3.group, glow3, workScreen.group);
    tourOnly3.push(isle3.group, glow3, workScreen.group);
    addOccluder(workScreen.group);
    // sekcja 4: walec z obrazów (gallery.js). ZAŚLEPKI: podać listę plików z img/playground/
    await yieldToMain();
    gallery = createGallery({ images: PLAYGROUND_IMAGES, count: 24, rows: 2, radius: 9, onTexture: (t) => renderer.initTexture(t) }); // rows: 3 – wcześniejszy, gęstszy układ (do ewentualnego powrotu)
    gallery.group.position.copy(TOUR.target4);
    if (liquidBack) gallery.keepColors();
    if (galleryWanted) gallery.load();
    const glow4 = new THREE.PointLight(0xff2a1a, 50, 40, 2);
    glow4.position.copy(TOUR.target4);
    rig.add(gallery.group, glow4);
    tourOnly4.push(gallery.group, glow4);
    // sekcja 5: kryształ (crystal.js) i owinięta wokół niego osobna nić lasera, obracana razem z nim
    await yieldToMain();
    crystal = createCrystal({ envMap: scene.environment, renderer });
    crystal.group.position.copy(TOUR.target5);
    rig.add(crystal.group);
    {
        const coil = [];
        for (let i = 0; i <= 28; i++) {
            const a = (i / 28) * Math.PI * 5, r = 5.4 + Math.sin(i * 0.7) * 0.4;
            coil.push(new THREE.Vector3(Math.sin(a) * r, 6.5 - (i / 28) * 13, Math.cos(a) * r));
        }
        crystalThread = createThread(coil);
        crystalThread.group.position.copy(TOUR.target5);
        threadScene.add(crystalThread.group);
    }
    tourOnly5.push(crystal.group, crystalThread.group);
    addOccluder(crystal.group);
    addOccluder(sygnet.group);
    // ekran jest klikalny jak nazwa projektu: prowadzi do strony projektu, który jest na nim pokazany
    {
        const caster = new THREE.Raycaster(), ndc = new THREE.Vector2();
        const rows = [...document.querySelectorAll('.work-row')];
        const overScreen = (x, y) => {
            if (!workScreen.group.visible || tour3 < 0.6) return false;
            const r = canvas.getBoundingClientRect();
            ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
            caster.setFromCamera(ndc, camera);
            return caster.intersectObjects(workScreen.meshes, false).length > 0;
        };
        let hoverScreen = false;
        // tooltip pod ekranem: "Odwiedź stronę" i "Kod na GitHubie" bieżącego projektu; trzyma się dolnej
        // krawędzi ekranu (rzut punktu ze sceny), znika chwilę po zjechaniu z ekranu i z tooltipa
        const SHOW_CODE = false;   // linki "Kod na GitHubie" na razie ukryte (adresy zostają w data-github przy projektach)
        const tip = document.querySelector('.work-tip');
        const tipSite = tip && tip.querySelector('[data-tip=site]'), tipCode = tip && tip.querySelector('[data-tip=code]');
        const tipP = new THREE.Vector3();
        let tipOn = false, tipHide = 0, tipRaf = 0, overTip = false;
        const placeTip = () => {
            tipP.set(0, -3.55, 0.4).applyMatrix4(workScreen.group.matrixWorld).project(camera);
            tip.style.left = ((tipP.x + 1) / 2 * innerWidth).toFixed(1) + 'px';
            tip.style.top = ((1 - tipP.y) / 2 * innerHeight).toFixed(1) + 'px';
            tipRaf = tipOn ? requestAnimationFrame(placeTip) : 0;
        };
        const setTip = (on) => {
            if (!tip) return;
            clearTimeout(tipHide);
            if (on) {
                const row = rows[workScreen.current];
                const site = row && row.getAttribute('href'), code = row && row.dataset.github;
                if (!site || site.startsWith('#')) return;                 // projekt bez adresu – bez tooltipa
                tipSite.href = site;
                tipCode.hidden = !(SHOW_CODE && code); if (code) tipCode.href = code;
                if (!tipOn) { tipOn = true; tip.classList.add('is-on'); if (!tipRaf) placeTip(); }
            } else {
                tipHide = setTimeout(() => { if (overTip) return; tipOn = false; tip.classList.remove('is-on'); }, 260);
            }
        };
        if (tip) {
            tip.addEventListener('pointerenter', () => { overTip = true; clearTimeout(tipHide); });
            tip.addEventListener('pointerleave', () => { overTip = false; setTip(false); });
            document.addEventListener('workactive', () => { if (tipOn) setTip(true); });
        }
        addEventListener('pointermove', (e) => {
            const on = overScreen(e.clientX, e.clientY) && !e.target.closest('a, button');
            if (on !== hoverScreen) {
                hoverScreen = on;
                document.documentElement.classList.toggle('cursor-link', on); // kursor z okręgiem jak nad linkiem
                if (e.pointerType === 'mouse') setTip(on);
            }
        }, { passive: true });
        addEventListener('scroll', () => { if (tipOn && tour3 < 0.6 || tour4 > 0.05) { overTip = false; setTip(false); } }, { passive: true });
        addEventListener('click', (e) => {
            if (e.target.closest('a, button') || !overScreen(e.clientX, e.clientY)) return;
            const row = rows[workScreen.current];
            if (row && row.getAttribute('href') && row.getAttribute('href') !== '#') row.click();
        });
    }
    // Próbnik: najechanie wysuwa obraz z walca, kliknięcie otwiera podgląd na pełnym ekranie
    {
        const caster = new THREE.Raycaster(), ndc = new THREE.Vector2();
        const box = document.querySelector('.lightbox');
        const img = box.querySelector('img.lightbox__img');
        const vid = box.querySelector('video.lightbox__img');
        const count = box.querySelector('.lightbox__count');
        let open = -1;
        const pick = (x, y) => {
            if (!gallery || tour4 < 0.9 || tour5 > 0.2 || open >= 0) return -1;
            const r = canvas.getBoundingClientRect();
            ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
            caster.setFromCamera(ndc, camera);
            const hit = caster.intersectObjects(gallery.meshes, false)[0];
            // tylko kafle z przodu walca (zwrócone do kamery)
            if (!hit || !hit.face) return -1;
            const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            return n.dot(caster.ray.direction) < 0 ? hit.object.userData.index : -1;
        };
        let hoverIdx = -1;
        addEventListener('pointermove', (e) => {
            const i = e.target.closest('a, button') ? -1 : pick(e.clientX, e.clientY);
            if (i !== hoverIdx) {
                hoverIdx = i;
                gallery && gallery.setHover(i);
                if (!document.documentElement.classList.contains('cursor-link') || i < 0)
                    document.documentElement.classList.toggle('cursor-link', i >= 0);
            }
        }, { passive: true });
        let seq = 0, freezeTimer = 0;
        // zwraca obietnicę: obraz jest już zdekodowany, więc podmiana nie pokazuje pustej ramki
        // ani przez chwilę poprzedniej pracy
        const show = (i) => {
            open = (i + gallery.count) % gallery.count;
            const isVid = gallery.isVideo(open);
            const token = ++seq;
            count.textContent = String(open + 1).padStart(2, '0') + ' / ' + String(gallery.count).padStart(2, '0');
            if (!isVid) {
                vid.pause();
                const url = gallery.imageUrl(open);
                const pre = new Image();
                pre.src = url;
                return pre.decode().catch(() => {}).then(() => {
                    if (token !== seq) return;
                    img.src = url;
                    img.hidden = false;
                    vid.hidden = true;
                });
            }
            img.hidden = true;
            vid.hidden = false;
            {
                const url = gallery.videoUrl(open);
                if (vid.dataset.src !== url) {
                    vid.dataset.src = url;
                    vid.poster = gallery.imageUrl(open); // miniatura widoczna, zanim nagranie się wczyta
                    vid.src = url;
                }
                vid.play().catch(() => {});
            }
            return Promise.resolve();
        };
        const close = () => {
            vid.pause(); open = -1; seq++;
            clearTimeout(freezeTimer); sceneFrozen = false;
            box.classList.remove('is-open'); box.setAttribute('aria-hidden', 'true');
        };
        addEventListener('click', (e) => {
            if (open >= 0 || e.target.closest('a, button')) return;
            const i = pick(e.clientX, e.clientY);
            if (i < 0) return;
            show(i).then(() => {
                if (open < 0) return; // zamknięty, zanim obraz się wczytał
                box.classList.add('is-open');
                box.setAttribute('aria-hidden', 'false');
                // scena staje po wejściu podglądu (450 ms – czas przejścia tła)
                clearTimeout(freezeTimer);
                freezeTimer = setTimeout(() => { if (open >= 0) sceneFrozen = true; }, 500);
            });
            gallery.setHover(-1);
            hoverIdx = -1;
            document.documentElement.classList.remove('cursor-link');
        });
        box.querySelector('.lightbox__close').addEventListener('click', close);
        box.querySelector('.lightbox__nav--prev').addEventListener('click', () => show(open - 1));
        box.querySelector('.lightbox__nav--next').addEventListener('click', () => show(open + 1));
        box.addEventListener('click', (e) => { if (e.target === box) close(); });
        // telefon: przesunięcie palcem w bok przełącza prace (strzałki zostają)
        let tx = 0, ty = 0, tt = 0;
        box.addEventListener('touchstart', (e) => {
            const t = e.changedTouches[0]; tx = t.clientX; ty = t.clientY; tt = performance.now();
        }, { passive: true });
        box.addEventListener('touchend', (e) => {
            if (open < 0) return;
            const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
            if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2 || performance.now() - tt > 800) return;
            show(open + (dx < 0 ? 1 : -1));
        }, { passive: true });
        // przy otwartym podglądzie strona pod nim stoi: przewijanie obracało walec i przesuwało kamerę
        // (w tle widać było przeskok). Blokada zdarzeń zamiast overflow: hidden – bez znikania paska
        // przewijania i przesunięcia układu.
        const hold = (e) => { if (open >= 0) e.preventDefault(); };
        addEventListener('wheel', hold, { passive: false });
        addEventListener('touchmove', hold, { passive: false });
        addEventListener('keydown', (e) => {
            if (open < 0) return;
            if ([' ', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key) && !e.target.closest('input, textarea, button')) e.preventDefault();
            if (e.key === 'Escape') close();
            if (e.key === 'ArrowLeft') show(open - 1);
            if (e.key === 'ArrowRight') show(open + 1);
        });
    }
    // aktywny projekt wybrany przewijaniem (skrypt w index.html) – ekran przełącza nagranie
    document.addEventListener('workactive', (e) => {
        if (workScreen) workScreen.show(e.detail);
        if (WORK_ACCENTS[e.detail] !== undefined) isle3.setAccent(WORK_ACCENTS[e.detail]);
    });
    islands.push(isle1, isle2);
} else {
    rig.add(V.block ? buildPlinth(V.block) : V.rods ? buildRods(V.rods) : buildSlats(V.slats));
}

/* ---------- Motyw jasny / ciemny ----------
   W jasnym: pręty jak malowany beton, jaśniejsze tło między nimi, więcej światła
   rozproszonego, łagodniejszy reflektor. Laptop zostaje space black — mocno się odcina. */
const LIGHT_SCENE = {
    rodColor: 0xf2f0ec,
    floorColor: 0xd2d0cb,
    blockColor: 0xffffff,            // v1: jasny beton (kolor mnoży teksturę — biały = pełna jasność tekstury)
    env: V.block ? 1.25 : 0.85,      // v1: jasny beton; v2/v3: jasne pręty — tekst ma mocny kontrast
    exposure: V.block ? 1.7 : 1.12,
    key: V.light.intensity * (V.block ? 0.8 : 0.6),
    rim: V.rim * 1.6,
    accent: ACCENT.dark * 0.5,       // w jasnym słabiej — nie brudzi bieli
};
const DARK_SCENE = {
    rodColor: V.rods ? V.rods.color : 0x0b0b0c,
    blockColor: 0xd8d8d6,
    floorColor: 0x030303,
    env: V.env,
    exposure: V.exposure,
    key: V.light.intensity,
    rim: V.rim,
    accent: ACCENT.dark,
};

function applySceneTheme(theme) {
    const t = theme === 'light' ? LIGHT_SCENE : DARK_SCENE;
    if (themed.rodMat) themed.rodMat.color.set(t.rodColor);
    if (themed.floorMat) themed.floorMat.color.set(t.floorColor);
    if (themed.blockMat) themed.blockMat.color.set(t.blockColor);
    if (ocean) ocean.setTheme(theme === 'light' ? 'light' : 'dark');
    for (const sc of themed.scenes) sc.environmentIntensity = t.env;
    for (const r of themed.renderers) r.toneMappingExposure = t.exposure;
    for (const k of themed.keys) k.intensity = t.key;
    for (const r of themed.rims) r.intensity = t.rim;
    glow.base = t.accent;
    for (const a of themed.accents) a.intensity = glow.base * glow.level;
}
applySceneTheme(document.documentElement.dataset.theme);

{
    const btn = document.querySelector('.theme-toggle');
    const root = document.documentElement;
    const label = () => btn && btn.setAttribute('aria-label',
        tr(root.dataset.theme === 'light' ? 'theme.toDark' : 'theme.toLight'));
    label();
    document.addEventListener('langchange', label);
    btn?.addEventListener('click', () => {
        const next = root.dataset.theme === 'light' ? 'dark' : 'light';
        root.classList.add('theme-anim');
        root.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch (e) {}
        applySceneTheme(next);
        label();
        setTimeout(() => root.classList.remove('theme-anim'), 450);
    });
}

/* ------------------------------------------------------------------ */
/* MacBook                                                             */
/* ------------------------------------------------------------------ */

const draco = new DRACOLoader();
draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(draco);

const hinges = []; // zawias widocznego laptopa + ewentualnie kopii rzucającej cień
let screenMaterial = null;
let display = null;   // siatka ekranu — do wyliczenia ujęcia "wejścia w ekran"
const screenFrame = { ready: false, center: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), normal: new THREE.Vector3(), w: 1, h: 1 };

function loadScreenTexture() {
    return new Promise((resolve, reject) => {
        texLoader.load(CONFIG.screen, (t) => {
            t.colorSpace = THREE.SRGBColorSpace;
            t.flipY = true; // UV-ki ekranu w tym modelu mają odwróconą oś V
            t.anisotropy = renderer.capabilities.getMaxAnisotropy();
            resolve(t);
        }, undefined, reject);
    });
}

async function loadLaptop() {
    const [gltf, screenTex] = await Promise.all([
        gltfLoader.loadAsync(CONFIG.model),
        loadScreenTexture(),
    ]);
    const model = gltf.scene;

    // Obudowa w kolorze space black
    model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const m = obj.material;
        if (m.metalness > 0.5 && m.color.r > 0.5 && m.color.r < 0.9 && !m.map) {
            m.color.set(0x2a2b2d);
            m.roughness = Math.max(m.roughness, 0.42);
        }
    });

    // Ekran: własny materiał, bez tone mappingu — kolory strony 1:1, bez prześwietlenia
    display = model.getObjectByName('Object_123');
    screenMaterial = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xffffff,
        emissiveMap: screenTex,
        emissiveIntensity: 0,
        roughness: 0.18,
        metalness: 0,
        toneMapped: false,
    });
    imageTex = screenTex;
    display.material = screenMaterial;
    display.castShadow = false;
    setupScreenVideo();

    // Klapa: przepinamy ją pod pivot ustawiony w osi zawiasu
    const lid = model.getObjectByName('VCQqxpxkUlzqcJI_62');
    const lidParent = lid.parent;
    const hinge = new THREE.Group();
    hinge.name = 'hinge';
    hinge.position.set(0, CONFIG.hinge.y, CONFIG.hinge.z);
    lidParent.add(hinge);
    hinge.add(lid);
    lid.position.set(0, -CONFIG.hinge.y, -CONFIG.hinge.z);
    hinge.rotation.x = CONFIG.hinge.closed;

    // Skala + ustawienie na podłożu
    const holder = new THREE.Group();
    holder.add(model);
    model.scale.setScalar(CONFIG.scale);
    holder.updateMatrixWorld(true);

    const base = model.getObjectByName('BoBvWqDHZjAeVrp_44');
    const box = new THREE.Box3().setFromObject(base);
    const c = box.getCenter(new THREE.Vector3());
    model.position.set(-c.x, -box.min.y, -c.z);

    holder.position.set(V.laptop.x, V.laptop.y + 0.001, V.laptop.z);
    holder.rotation.y = V.laptop.yaw;
    holder.updateMatrixWorld(true);
    laptopSphere = new THREE.Box3().setFromObject(holder).getBoundingSphere(new THREE.Sphere());
    laptopSphere.radius *= 1.6;
    hinges.push(hinge);

    if (front) {
        front.scene.add(holder);
        // niewidoczna kopia w dolnej scenie — nie rysuje kolorów, tylko rzuca cień na podłoże
        const caster = holder.clone(true);
        const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
        caster.traverse((o) => { if (o.isMesh) { o.material = shadowOnly; o.receiveShadow = false; } });
        hinges.push(caster.getObjectByName('hinge'));
        rig.add(caster);
    } else {
        rig.add(holder);
    }

    if (THREAD_FX) buildThread(holder);
    measureScreen();
}

// Wideo na ekranie: podmienia zrzut, gdy zacznie grać. Bez wideo (autoplay zablokowany,
// prefers-reduced-motion) zostaje zrzut ekranu.
let screenVideo = null;

function afterPageLoad(fn) {
    const go = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 200));
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
}

function setupScreenVideo() {
    if (!CONFIG.video || reduceMotion) return;
    const v = document.createElement('video');
    // Plik wczytany w całości (Blob) — pętla i start od zera działają na każdym serwerze,
    // także na prostym lokalnym bez obsługi zapytań HTTP Range.
    // Pobieranie rusza dopiero po wczytaniu strony – nie konkuruje z tym, co potrzebne na start.
    // Do tego czasu ekran pokazuje statyczny zrzut (startScreenVideo czeka na src).
    afterPageLoad(() => {
        fetch(CONFIG.video)
            .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
            .then((blob) => { v.src = URL.createObjectURL(blob); })
            .catch(() => { v.src = CONFIG.video; });
    });
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.addEventListener('playing', () => {
        if (videoTex) return;
        const t = new THREE.VideoTexture(v);
        t.colorSpace = THREE.SRGBColorSpace; // flipY domyślnie true — jak przy zrzucie
        // Three.js domyślnie wyłącza mipmapy dla wideo — wtedy drobny tekst na małym,
        // pochylonym ekranie migocze i "szarpie" w ruchu. Włączamy je jak przy zrzucie.
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        videoTex = t;
        if (!videoHeld) setScreenMap(t);
    }, { once: true });
    screenVideo = v; // startuje dopiero, gdy ekran się zapala (startScreenVideo)
}

// Podmiana obrazu na ekranie. needsUpdate jest konieczne: wideo jest dekodowane z sRGB
// w shaderze (DECODE_VIDEO_TEXTURE_EMISSIVE), a obraz sprzętowo — bez przebudowy shadera
// wideo wychodzi prześwietlone. Oba warianty shadera trafiają do pamięci podręcznej.
function setScreenMap(tex) {
    if (screenMaterial.emissiveMap === tex) return;
    screenMaterial.emissiveMap = tex;
    screenMaterial.needsUpdate = true;
}

// Wideo rusza od początku w chwili zapalenia ekranu — po otwarciu klapy widać
// ładowanie Heuristiki z trójkątem. Zablokowany autoplay → zostaje obraz statyczny.
let videoStarted = false;
let videoTex = null;
let imageTex = null; // statyczna klatka z 3,0 s (pełne hero) = okładka sekcji w v3

function startScreenVideo() {
    if (!screenVideo || videoStarted || !screenVideo.src) return; // plik jeszcze się wczytuje
    videoStarted = true;
    screenVideo.currentTime = 0;
    screenVideo.play().catch(() => {});
}

// v3: na czas lotu kamery ekran pokazuje statyczną klatkę z pełnym hero (ten sam obraz
// co okładka sekcji), a wideo stoi. Po powrocie na górę wideo gra dalej.
let videoHeld = false;

function syncScreenVideo(s) {
    if (!screenVideo) return;
    const hold = s > 0.01;
    if (hold === videoHeld) return; // działamy tylko przy zmianie stanu
    videoHeld = hold;
    if (hold) {
        screenVideo.pause();
        setScreenMap(imageTex);
    } else {
        if (videoTex) setScreenMap(videoTex);
        if (videoStarted) screenVideo.play().catch(() => {});
    }
}

// Geometria ekranu w świecie przy otwartej klapie: środek, osie, wymiary.
// Liczona ze współrzędnych tekstury (UV), a nie z obrysu siatki: dopasowujemy
// płaszczyznę pos = O + u·U + v·V do wszystkich wierzchołków (najmniejsze kwadraty)
// i bierzemy dokładnie prostokąt u, v ∈ [0, 1] — czyli tam, gdzie leży obraz strony.
function measureScreen() {
    const prev = hinges.map((h) => h.rotation.x);
    for (const h of hinges) h.rotation.x = CONFIG.hinge.open;
    display.updateWorldMatrix(true, false);

    const pos = display.geometry.attributes.position;
    const uv = display.geometry.attributes.uv;
    const M = new Array(9).fill(0);
    const bx = [0, 0, 0], by = [0, 0, 0], bz = [0, 0, 0];
    for (let i = 0; i < pos.count; i++) {
        const r = [uv.getX(i), uv.getY(i), 1];
        for (let a = 0; a < 3; a++) {
            for (let b = 0; b < 3; b++) M[a * 3 + b] += r[a] * r[b];
            bx[a] += r[a] * pos.getX(i);
            by[a] += r[a] * pos.getY(i);
            bz[a] += r[a] * pos.getZ(i);
        }
    }
    const inv = new THREE.Matrix3().set(...M).invert();
    const solve = (b) => new THREE.Vector3(...b).applyMatrix3(inv); // [cU, cV, c0]
    const sx = solve(bx), sy = solve(by), sz = solve(bz);
    const at = (u, v) => display.localToWorld(new THREE.Vector3(
        sx.x * u + sx.y * v + sx.z,
        sy.x * u + sy.y * v + sy.z,
        sz.x * u + sz.y * v + sz.z
    ));
    // flipY = true → górny wiersz obrazu leży przy v = 1
    const center = at(0.5, 0.5);
    const top = at(0.5, 1);
    const bottom = at(0.5, 0);
    const right = at(1, 0.5);

    screenFrame.center.copy(center);
    screenFrame.up.subVectors(top, bottom);
    screenFrame.h = screenFrame.up.length();
    screenFrame.up.normalize();
    screenFrame.right.subVectors(right, center);
    screenFrame.w = screenFrame.right.length() * 2;
    screenFrame.right.normalize();
    // normalna skierowana do widza (w stronę kamery z ujęcia startowego)
    screenFrame.normal.crossVectors(screenFrame.right, screenFrame.up).normalize();
    const toCam = new THREE.Vector3().copy(lookAt).addScaledVector(camDir, camDist).sub(center);
    if (screenFrame.normal.dot(toCam) < 0) screenFrame.normal.negate();
    screenFrame.ready = true;

    hinges.forEach((h, i) => (h.rotation.x = prev[i]));
}

/* ------------------------------------------------------------------ */
/* Układ — kamera ustawiana kątem (elevation/azimuth) i odległością    */
/* ------------------------------------------------------------------ */

const view = { w: 1, h: 1, offX: 0, offY: 0 };
const camDir = new THREE.Vector3();
let camDist = 30;
const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();

function layout() {
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    renderer.setSize(w, h, false);
    if (front) front.renderer.setSize(w, h, false);
    if (liquidBack) liquidBack.setSize(w, h);
    if (liquidFront) liquidFront.setSize(w, h);
    camera.aspect = w / h;

    // Szeroko (≥ 1024 px): lewa kolumna na tekst, scena wyśrodkowana w pozostałym miejscu.
    // Wąsko: scena na środku, tekst leży na słupie (jasny kolor w CSS).
    const wide = w >= 1024;
    const textCol = wide ? Math.min(Math.max(w * 0.38, 280), 760) + 40 : 0; // kolumna tekstu (38vw) + margines
    const sceneAspect = (w - textCol) / h;
    const cam = V.camera;
    const fitWidth = wide ? cam.fitWide : cam.fitNarrow;
    const hFov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * sceneAspect);
    const dist = Math.max(fitWidth / 2 / Math.tan(hFov / 2), cam.minDist);

    // kierunek od punktu patrzenia do kamery
    camDir.set(
        Math.sin(cam.azimuth) * Math.cos(cam.elevation),
        Math.sin(cam.elevation),
        Math.cos(cam.azimuth) * Math.cos(cam.elevation)
    );
    camDist = dist;
    view.w = w;
    view.h = h;
    view.offX = -textCol / 2;
    // telefon: tekst stoi nad laptopem, więc scena schodzi niżej
    const phone = w <= 720;
    view.offY = -h * ((phone && cam.offsetYPhone !== undefined) ? cam.offsetYPhone : (cam.offsetY ?? 0.02));
    camera.setViewOffset(w, h, view.offX, view.offY, w, h);
    camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ */
/* Animacja                                                            */
/* ------------------------------------------------------------------ */

const ease = {
    inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outQuart: (t) => 1 - Math.pow(1 - t, 4),
};
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);

let introStart = null;

/* Scroll: hero w v2 siedzi w kontenerze .scrolly (position: sticky).
   0 = laptop na podłożu, ~0.9 = ekran wypełnia okno, 1 = hero przeniknięte w następną sekcję. */
const scrolly = hero.closest('.scrolly');
const fadeEls = [...hero.querySelectorAll('.hero__title, .hero__bar, .hero__statement, .hero__clients')];
const heroCover = hero.querySelector('.hero__cover');
const SCROLL = { flightEnd: 0.9 };

function scrollProgress() {
    if (!scrolly) return 0;
    const r = scrolly.getBoundingClientRect();
    const range = scrolly.offsetHeight - window.innerHeight;
    return range > 0 ? clamp01(-r.top / range) : 0;
}

const basePos = new THREE.Vector3();
const endPos = new THREE.Vector3();
const aim = new THREE.Vector3();

// Ujęcie końcowe: kamera na wprost ekranu, w takiej odległości, żeby ekran
// pokrył okno (poziome okno) albo zmieścił się na szerokość (pionowe okno — telefon).
function screenShot() {
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const a = view.w / view.h;
    const dH = screenFrame.h / (2 * t);
    const dW = screenFrame.w / (2 * t * a);
    const d = a < 1 ? Math.max(dH, dW) : Math.min(dH, dW);
    endPos.copy(screenFrame.center).addScaledVector(screenFrame.normal, d);
}

const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
});

let tour3 = 0, tourCam3 = null, tourLook3 = null;
let tour4 = 0, tourCam4 = null, tourLook4 = null, labSpin = 0, labVel = 0;
let tour5 = 0, tourCam5 = null, tourLook5 = null, talkRot = 0;
const tourPos5 = new THREE.Vector3(), tourAim5 = new THREE.Vector3();
const tourPos4 = new THREE.Vector3(), tourAim4 = new THREE.Vector3();
const tourPos3 = new THREE.Vector3(), tourAim3 = new THREE.Vector3(), tourRight = new THREE.Vector3();
let tour = 0, tourLast = null, tourGlow = '', tourCam = null, tourLook = null, tourPrev = 0, tourSpeed = 0;
const tourPos1 = new THREE.Vector3(), tourPos2 = new THREE.Vector3(), tourMid = new THREE.Vector3();
const tourAim = new THREE.Vector3(), tourPool = new THREE.Vector3(), tourDir = new THREE.Vector3();
const isleCaster = new THREE.Raycaster(), isleNdc = new THREE.Vector2(), isleLast = new THREE.Vector2();
let isleSpeed = 0;
function tourStep(now) {
    const dt = tourLast === null ? 0 : Math.min((now - tourLast) / 1000, 0.05);
    tourLast = now;
    const goal = clamp01(window.scrollY / (window.innerHeight * TOUR.scroll));
    tour = reduceMotion ? Math.round(goal) : tour + (goal - tour) * (1 - Math.exp(-dt * 3.2));
    const e = ease.inOutCubic(tour);

    // ujęcie sekcji 2: z prawej strony, niżej, prawie na wprost znaku
    tourDir.set(
        Math.sin(TOUR.azimuth) * Math.cos(TOUR.elevation),
        Math.sin(TOUR.elevation),
        Math.cos(TOUR.azimuth) * Math.cos(TOUR.elevation)
    );
    tourPos1.copy(camera.position);
    tourPos2.copy(TOUR.target).addScaledVector(tourDir, TOUR.dist);
    if (!tourCam) {
        tourCam = new THREE.CatmullRomCurve3([tourPos1.clone(), ...TOUR.dive.map((v) => new THREE.Vector3(...v)), tourPos2.clone()], false, 'centripetal');
        tourLook = new THREE.CatmullRomCurve3([lookAt.clone(), ...TOUR.look.map((v) => new THREE.Vector3(...v)), TOUR.target.clone()], false, 'centripetal');
    }
    // początek trasy idzie za bieżącym ujęciem (paralaksa, zmiana rozmiaru okna)
    tourCam.points[0].copy(tourPos1);
    tourCam.points[tourCam.points.length - 1].copy(tourPos2);
    tourLook.points[0].copy(lookAt);
    if (tour > 0.0005) {
        tourCam.getPoint(e, camera.position);
        // wzrok wyprzedza ruch – kamera najpierw "patrzy", potem leci
        tourLook.getPoint(ease.inOutCubic(clamp01(tour * 1.15)), tourAim);
    } else {
        tourAim.copy(lookAt);
    }
    // sekcja 3 (prace): drugie nurkowanie – z ujęcia znaku dalej w głąb, do wyspy z ramą
    const g3 = clamp01((window.scrollY - window.innerHeight * TOUR.scroll) / (window.innerHeight * TOUR.scroll));
    tour3 = reduceMotion ? Math.round(g3) : tour3 + (g3 - tour3) * (1 - Math.exp(-dt * 3.2));
    if (tour3 > 0.0005) {
        const e3 = ease.inOutCubic(tour3);
        const T3 = TOUR.target3;
        tourDir.set(Math.sin(TOUR.azimuth3) * Math.cos(TOUR.elevation3), Math.sin(TOUR.elevation3), Math.cos(TOUR.azimuth3) * Math.cos(TOUR.elevation3));
        // telefon (pionowy kadr): kamera dalej, żeby ekran zmieścił się na szerokość, i ekran w górnej
        // połowie – lista projektów zajmuje dół
        const portrait = camera.aspect < 1;
        const fitK = portrait ? Math.min(2.4, 0.95 / camera.aspect) : 1;
        tourPos3.copy(T3).addScaledVector(tourDir, TOUR.dist3 * fitK);
        // kadr: wyspa po prawej, lista prac po lewej – cel przesunięty w lewo względem kamery
        tourRight.crossVectors(THREE.Object3D.DEFAULT_UP, tourDir).normalize();
        tourAim3.copy(T3).addScaledVector(tourRight, portrait ? 0 : 0.5);
        tourAim3.y += portrait ? 2 : 4.5;   // kadr na ramę; telefon: rama w górnej części, nad kartami projektów
        if (!tourCam3) {
            tourCam3 = new THREE.CatmullRomCurve3([tourPos2.clone(), ...TOUR.dive3.map((v) => new THREE.Vector3(...v)), tourPos3.clone()], false, 'centripetal');
            tourLook3 = new THREE.CatmullRomCurve3([TOUR.target.clone(), ...TOUR.look3.map((v) => new THREE.Vector3(...v)), tourAim3.clone()], false, 'centripetal');
        }
        // początek drugiego nurkowania = bieżące ujęcie z pierwszego (a nie zawsze ujęcie znaku):
        // przy skoku w górę strony kamera nie przeskakuje do sekcji 2, gdy obiekty są już ukryte
        tourCam3.points[0].copy(camera.position);
        tourCam3.points[tourCam3.points.length - 1].copy(tourPos3);
        tourLook3.points[0].copy(tourAim);
        tourLook3.points[tourLook3.points.length - 1].copy(tourAim3);
        tourCam3.getPoint(e3, camera.position);
        tourLook3.getPoint(ease.inOutCubic(clamp01(tour3 * 1.15)), tourAim);
    }
    // sekcja 4 (Próbnik): trzecie nurkowanie do walca, potem przewijanie obraca walec
    {
        const labEl = document.getElementById('probnik');
        const H = window.innerHeight;
        const P = labEl ? labEl.offsetTop : 1e9;
        const g4 = dive4(window.scrollY, H);
        tour4 = reduceMotion ? Math.round(g4) : tour4 + (g4 - tour4) * (1 - Math.exp(-dt * 3.2));
        const spinGoal = Math.max(0, (window.scrollY - (P + H * 0.5)) / H);
        const prevSpin = labSpin;
        labSpin = reduceMotion ? spinGoal : labSpin + (spinGoal - labSpin) * (1 - Math.exp(-dt * 4));
        // prędkość wygładzona: surowa pochodna skacze przy każdym kroku kółka/gładzika i przy nierównym
        // czasie klatek, a od niej zależy wygięcie kafli – bez wygładzenia walec drżał przy przewijaniu
        const rawVel = dt > 0.004 ? (labSpin - prevSpin) / dt : labVel;
        labVel += (rawVel - labVel) * (1 - Math.exp(-dt * 5));
        if (tour4 > 0.0005) {
            const e4 = ease.inOutCubic(tour4);
            const T4 = TOUR.target4;
            const portrait = camera.aspect < 1;
            tourDir.set(Math.sin(TOUR.azimuth4) * Math.cos(TOUR.elevation4), Math.sin(TOUR.elevation4), Math.cos(TOUR.azimuth4) * Math.cos(TOUR.elevation4));
            tourPos4.copy(T4).addScaledVector(tourDir, TOUR.dist4 * (portrait ? Math.min(2.2, 0.9 / camera.aspect) : 1));
            tourRight.crossVectors(THREE.Object3D.DEFAULT_UP, tourDir).normalize();
            tourAim4.copy(T4).addScaledVector(tourRight, portrait ? 0 : -1); // pierwotne ustawienie: walec po prawej, obok tekstu
            tourAim4.y -= portrait ? 4 : 1.2;   // walec wyżej w kadrze – na dole jest tekst sekcji
            if (!tourCam4) {
                // trasa omija wyspę z pracami: najpierw w bok i w dół obok niej, potem łukiem do walca
                // jeden gładki łuk: w dół obok wyspy (z dala od niej), potem płynnie do walca
                tourCam4 = new THREE.CatmullRomCurve3([camera.position.clone(), new THREE.Vector3(60, -134, -204), tourPos4.clone()], false, 'centripetal');
                tourLook4 = null;
            }
            tourCam4.points[0].copy(camera.position);
            tourCam4.points[2].copy(tourPos4);
            const from = tourAim.clone();               // cel z sekcji 3
            tourCam4.getPoint(e4, camera.position);
            // wzrok jak przy locie: w środku drogi patrzy przed siebie (styczna toru), na końcach na cele sekcji
            const ahead = tourCam4.getTangent(Math.min(0.999, e4 + 0.02)).multiplyScalar(30).add(camera.position);
            const wa = (1 - e4) * (1 - e4), wb = e4 * e4, wm = 1 - wa - wb;
            tourAim.set(
                from.x * wa + ahead.x * wm + tourAim4.x * wb,
                from.y * wa + ahead.y * wm + tourAim4.y * wb,
                from.z * wa + ahead.z * wm + tourAim4.z * wb);
        }
    }
    // pełna rozdzielczość tylko w sekcji z projektami (przełączenie raz przy wejściu/wyjściu)
    if (V.ocean && FULL_PR > LOW_PR) {
        const pr = tour3 > 0.6 && tour4 < 0.4 ? FULL_PR : Math.min(LOW_PR, FULL_PR);
        if (pr !== renderer.getPixelRatio()) {
            renderer.setPixelRatio(pr);
            layout();
            if (stars) stars.material.uniforms.uPR.value = pr;
        }
    }
    // sekcja 5 (kontakt): czwarte nurkowanie do kryształu, potem przewijanie obraca kryształ z laserem
    {
        const el5 = document.getElementById('kontakt');
        const H = window.innerHeight;
        const P = el5 ? el5.offsetTop : 1e9;
        const g5 = clamp01((window.scrollY - (P - H)) / (H * 1.5));
        tour5 = reduceMotion ? Math.round(g5) : tour5 + (g5 - tour5) * (1 - Math.exp(-dt * 3.2));
        const rotGoal = Math.max(0, (window.scrollY - (P + H * 0.5)) / H);
        talkRot = reduceMotion ? rotGoal : talkRot + (rotGoal - talkRot) * (1 - Math.exp(-dt * 4));
        if (tour5 > 0.0005) {
            const e5 = ease.inOutCubic(tour5);
            const T5 = TOUR.target5;
            const portrait = camera.aspect < 1;
            tourDir.set(Math.sin(TOUR.azimuth5) * Math.cos(TOUR.elevation5), Math.sin(TOUR.elevation5), Math.cos(TOUR.azimuth5) * Math.cos(TOUR.elevation5));
            tourPos5.copy(T5).addScaledVector(tourDir, TOUR.dist5 * (portrait ? Math.min(2.2, 0.9 / camera.aspect) : 1));
            tourRight.crossVectors(THREE.Object3D.DEFAULT_UP, tourDir).normalize();
            // na komputerze kadr jest przesunięty w prawo (kolumna tekstu) – kompensujemy, żeby kryształ był na środku
            tourAim5.copy(T5); // kryształ dokładnie na środku ekranu
            if (!tourCam5) {
                tourCam5 = new THREE.CatmullRomCurve3([camera.position.clone(), new THREE.Vector3(-30, -170, -320), tourPos5.clone()], false, 'centripetal');
                tourLook5 = new THREE.CatmullRomCurve3([tourAim.clone(), new THREE.Vector3(-16, -180, -340), tourAim5.clone()], false, 'centripetal');
            }
            tourCam5.points[0].copy(camera.position);
            tourCam5.points[2].copy(tourPos5);
            tourLook5.points[0].copy(tourAim);
            tourLook5.points[2].copy(tourAim5);
            tourCam5.getPoint(e5, camera.position);
            tourLook5.getPoint(ease.inOutCubic(clamp01(tour5 * 1.15)), tourAim);
        }
        if (crystal) {
            const rot = talkRot * Math.PI * 1.5 + now / 1000 * 0.08;
            crystal.update(rot, now / 1000);
            crystalThread.group.rotation.y = rot * 1.3;      // laser obraca się razem z kryształem (trochę szybciej)
            crystalThread.update(now / 1000, clamp01((tour5 - 0.3) / 0.6), camera, liqPointer && liqPointer.live ? liqPointer : null, dt);
            crystalThread.setHead(clamp01(talkRot), 1.2);
        }
    }
    camera.lookAt(tourAim);
    if (workScreen) {
        if (tour > 0.5) workScreen.load();                 // nagrania projektów: pobierane w drodze do sekcji 3
        workScreen.update(now / 1000, dt);
    }
    if (gallery) gallery.update(labSpin * Math.PI * 1.2 + now / 1000 * 0.05, labVel * 0.25, now / 1000, dt);

    // wyspa 2 i znak pojawiają się dopiero w drodze – w sekcji 1 nie zaśmiecają kadru
    for (const o of tourOnly) show(o, tour > 0.4);
    for (const o of tourOnly3) show(o, tour3 > 0.35);   // wyspa z pracami wyłania się w drugim nurkowaniu
    for (const o of tourOnly4) show(o, tour4 > 0.3);    // walec wyłania się w trzecim nurkowaniu
    for (const o of tourOnly5) show(o, tour5 > 0.3);    // kryształ wyłania się w czwartym nurkowaniu

    // poczucie nurkowania: prędkość zjazdu poszerza kadr i lekko przechyla kamerę,
    // mgła gęstnieje w głębi i zmienia kolor z czerwonego na zielony
    const speed = dt > 0 ? Math.abs(tour - tourPrev) / dt : 0;
    tourPrev = tour;
    tourSpeed += (Math.min(speed, 0.6) - tourSpeed) * (1 - Math.exp(-dt * 4));
    const swell = Math.sin(Math.PI * e);                    // 0 na końcach, 1 w połowie drogi
    camera.rotateZ(Math.sin(now / 1000 * 0.6) * 0.02 * swell + tourSpeed * 0.12);
    const fov = 24 + swell * 8 + tourSpeed * 10;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    if (scene.fog) {
        scene.fog.density = 0.007 + swell * 0.026 + e * 0.004; // rzadka przy laptopie, gęsta w drodze w głąb
        scene.fog.color.setRGB(0.028, 0.008, 0.006); // ta sama ciemna czerwień w całej głębi
    }
    if (ocean) {
        tourPool.copy(tourAim);
        ocean.setTour(e, tourPool, camera.position);
    }
    if (sygnet) sygnet.update(now / 1000);
    if (stars) { stars.position.copy(camera.position); stars.material.uniforms.uTime.value = now / 1000; }
    // kamienie uciekają przed kursorem: promień spod kursora + siła zależna od szybkości ruchu
    let isleRay = null;
    if (liqPointer && liqPointer.live && !reduceMotion) {
        isleNdc.set(liqPointer.x * 2 - 1, liqPointer.y * 2 - 1);
        isleCaster.setFromCamera(isleNdc, camera);
        const moved = Math.hypot(liqPointer.x - isleLast.x, liqPointer.y - isleLast.y) / Math.max(dt, 1e-3);
        isleSpeed += (Math.min(moved, 3) - isleSpeed) * Math.min(1, dt * 8);
        isleLast.set(liqPointer.x, liqPointer.y);
        isleRay = { origin: isleCaster.ray.origin, direction: isleCaster.ray.direction, strength: 0.25 + isleSpeed * 1.4 };
    }
    // wyspy poza kadrem nie są rysowane ani liczone (trawa i kamienie nie mają automatycznego odcinania)
    updateFrustum();
    for (const isle of islands) {
        _cullS.center.setFromMatrixPosition(isle.group.matrixWorld);
        _cullS.center.y -= isle.bounds * 0.15;
        _cullS.radius = isle.bounds;
        const inView = _frustum.intersectsSphere(_cullS);
        if (inView !== isle.inView) {
            isle.inView = inView;
            for (const c of isle.group.children) c.visible = inView;
        }
        if (inView && isle.group.visible) isle.update(now / 1000, dt, isleRay);
    }
    if (thread) thread.setHead(thread.nearestS(tourAim), tour > 0.002 && tour < 0.998 ? 1.4 : 0.6);

    // poświata tła (CSS) – z czerwieni w zieleń
    const g = TOUR.glowA.map((v, i) => Math.round(THREE.MathUtils.lerp(v, TOUR.glowB[i], e))).join(', ');
    if (g !== tourGlow) { hero.style.setProperty('--deep-glow', g); tourGlow = g; }
}

function update(now) {
    const s = scrollProgress();
    syncScreenVideo(s);
    const intro = reduceMotion ? 1
        : introStart === null ? 0
        : clamp01((now - introStart - CONFIG.intro.delay) / CONFIG.intro.duration);
    // przewinięcie w trakcie intro — dokończ otwieranie szybciej
    const p = introStart === null ? intro : Math.max(intro, clamp01(s * 6));
    // lot kamery do ekranu (bez ruchu przy prefers-reduced-motion — wtedy tylko przenikanie)
    const k = reduceMotion || !screenFrame.ready ? 0 : ease.inOutCubic(clamp01(s / SCROLL.flightEnd));
    const fade = clamp01((s - SCROLL.flightEnd) / (1 - SCROLL.flightEnd));

    // 1. klapa
    const angle = THREE.MathUtils.lerp(CONFIG.hinge.closed, CONFIG.hinge.open, ease.inOutCubic(p));
    for (const h of hinges) {
        h.rotation.x = angle;
    }

    // 2. ekran zapala się w drugiej połowie ruchu
    if (screenMaterial) {
        if (p >= 0.38) startScreenVideo(); // chwilę przed zapaleniem — wideo zdąży ruszyć, zanim ekran rozbłyśnie
        // pod koniec lotu pełna jasność — tak jak obraz w następnej sekcji
        const bright = THREE.MathUtils.lerp(CONFIG.screenBrightness, 1, k);
        screenMaterial.emissiveIntensity = ease.outQuart(clamp01((p - 0.45) / 0.55)) * bright;
    }

    // 3. kamera najeżdża (bez obrotu sceny — krawędzie podłoża nigdy nie wchodzą w kadr)
    const c = ease.outQuart(p);

    // 4. subtelna paralaksa za kursorem
    if (!reduceMotion) {
        pointer.x += (pointer.tx - pointer.x) * 0.04;
        pointer.y += (pointer.ty - pointer.y) * 0.04;
    }
    const par = reduceMotion ? 0 : c * (1 - k);
    camera.position.copy(lookAt).addScaledVector(camDir, camDist * THREE.MathUtils.lerp(1.1, 1, c));
    // paralaksa w płaszczyźnie ekranu
    camRight.crossVectors(THREE.Object3D.DEFAULT_UP, camDir).normalize();
    camUp.crossVectors(camDir, camRight).normalize();
    camera.position.addScaledVector(camRight, pointer.x * 1.4 * par);
    camera.position.addScaledVector(camUp, -pointer.y * 0.8 * par);
    camera.lookAt(lookAt);

    // 4b. v4: przelot między sekcjami – kamera leci łukiem od laptopa do znaku,
    // z bezwładnością (miękki start i hamowanie), kolory przechodzą z czerwieni w zieleń
    if (V.ocean) tourStep(now);

    // 5. scroll: lot do ekranu + wyśrodkowanie kadru
    // Kamera przez cały lot celuje w punkt, który płynnie przechodzi ze środka sceny
    // na środek ekranu — dzięki temu ekran nie ucieka z kadru po drodze.
    if (k > 0) {
        basePos.copy(camera.position);
        screenShot();
        camera.position.lerpVectors(basePos, endPos, k);
        aim.lerpVectors(lookAt, screenFrame.center, k);
        camera.up.lerpVectors(THREE.Object3D.DEFAULT_UP, screenFrame.up, k).normalize();
        camera.lookAt(aim);
        camera.up.copy(THREE.Object3D.DEFAULT_UP);
    }
    // sekcja 5: kryształ w geometrycznym środku ekranu – przesunięcie kadru (pod kolumnę tekstu) płynnie znika
    const vc = 1 - ease.inOutCubic(clamp01(tour5));
    camera.setViewOffset(view.w, view.h, view.offX * (1 - k) * vc, view.offY * (1 - k) * vc, view.w, view.h);
    camera.updateProjectionMatrix();

    // 6. napisy znikają na początku przewijania, na końcu ekran 3D przenika w płaski obraz
    if (scrolly) {
        // bez przewinięcia nie ustawiamy krycia inline — nie nadpisze animacji wejścia
        const textOpacity = s > 0 ? String(1 - clamp01(s / 0.2)) : '';
        for (const el of fadeEls) el.style.opacity = textOpacity;
        // przenikanie do płaskiego obrazu w przypiętym hero — po odpięciu leży on
        // dokładnie na okładce sekcji i przewija się razem z nią
        if (heroCover) heroCover.style.opacity = String(fade);
        // po pełnym przenikaniu hero wygląda jak okładka sekcji — chowamy je, żeby nie
        // zasłaniało treści, która na telefonie zaczyna się tuż pod obrazem
        hero.style.visibility = fade >= 0.999 ? 'hidden' : '';
    }
}

/* ------------------------------------------------------------------ */
/* Pętla — renderuj tylko, gdy hero jest widoczne                      */
/* ------------------------------------------------------------------ */

let visible = true;
let rafId = null;

function frame() {
    if (sceneFrozen || prewarming) { rafId = visible ? requestAnimationFrame(frame) : null; lastFrame = performance.now(); return; }
    // pierwsza klatka narysowana — pokaż scenę (podłoże, światło), zanim wczyta się laptop
    if (hero.dataset.state === 'loading') hero.dataset.state = 'scene';
    update(performance.now()); // ta sama baza czasu co introStart
    updateGlow();
    const now = performance.now();
    const dt = Math.min((now - lastFrame) / 1000, 1 / 20);
    lastFrame = now;
    if (thread) {
        const k = reduceMotion ? 1 : introStart === null ? 0
            : clamp01((now - introStart - CONFIG.intro.delay - 900) / THREAD.drawMs);
        const draw = 1 - Math.pow(1 - k, 3);
        // sekcja 1: nić rysuje się do laptopa; przewijanie dociąga ją w głąb, tuż przed kamerą
        const s1 = thread.s1 ?? 1, s2 = thread.s2 ?? 1;
        const s3 = thread.s3 ?? 1;
        const reachOf = (a, b, c) => c > 0.001 ? s3 + (1 - s3) * clamp01(c * 1.3)
            : b > 0.001 ? s2 + (s3 - s2) * clamp01(b * 1.3)
            : s1 + (s2 - s1) * clamp01(a * 1.3);
        // w przód nić wysuwa się płynnie (za kamerą); przy cofaniu chowa się od razu do miejsca,
        // które wynika z przewinięcia – dalsze odcinki nie nakładają się na wcześniejsze sceny
        const H = window.innerHeight, Y = window.scrollY;
        const goalReach = reachOf(clamp01(Y / (H * TOUR.scroll)), clamp01((Y - H * TOUR.scroll) / (H * TOUR.scroll)), dive4(Y, H));
        const reach = Math.min(reachOf(tour, tour3, tour4), goalReach);
        thread.update(now / 1000, k >= 1 ? reach : draw * s1, camera, liqPointer && liqPointer.live ? liqPointer : null, dt);
    }
    if (ocean) ocean.update(now / 1000, dt, camera, renderer, camera.position.distanceTo(V.ocean ? tourAim : lookAt), liqPointer && liqPointer.live ? liqPointer : null);
    if (liquidBack) liquidBack.render(scene, camera, liqPointer, dt);
    else renderer.render(scene, camera);
    if (thread) {
        renderer.autoClear = false;
        // głębia zasłaniających obiektów (rama z pracami, znak) – laser chowa się za nimi
        if (occluders.length) {
            renderer.clearDepth();
            scene.overrideMaterial = depthOnly;
            camera.layers.set(OCCLUDE_LAYER);
            renderer.render(scene, camera);
            camera.layers.set(0);
            scene.overrideMaterial = null;
        }
        renderer.render(threadScene, camera);
        renderer.autoClear = true;
    }
    if (front) {
        // górne płótno rysuje tylko laptopa – gdy laptop jest poza kadrem, płótno się chowa i nie jest
        // rysowane; cień reflektora (potrzebny tylko przy laptopie) przestaje być wtedy przeliczany
        updateFrustum();
        const on = !laptopSphere || _frustum.intersectsSphere(laptopSphere);
        if (on !== frontOn) {
            frontOn = on;
            front.renderer.domElement.style.visibility = on ? '' : 'hidden';
            renderer.shadowMap.autoUpdate = on;
            renderer.shadowMap.needsUpdate = true;
        }
        if (on) {
            if (liquidFront) liquidFront.render(front.scene, camera, liqPointer, dt);
            else front.renderer.render(front.scene, camera);
        }
    }
    rafId = visible ? requestAnimationFrame(frame) : null;
}

new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (screenVideo && videoStarted && !videoHeld) {
        if (visible) screenVideo.play().catch(() => {});
        else screenVideo.pause(); // hero poza ekranem — nie dekoduj wideo
    }
    if (visible && rafId === null) rafId = requestAnimationFrame(frame);
}).observe(hero);

window.addEventListener('resize', layout);
layout();

loadLaptop()
    .then(async () => {
        if (V.ocean) await prewarmScene(); // loader kończy dopiero po przygotowaniu sceny
        hero.dataset.state = 'ready';
        // z loaderem: wejście (laser, klapa laptopa) startuje dopiero, gdy użytkownik wejdzie na stronę
        if (document.documentElement.classList.contains('is-loading')) {
            document.addEventListener('siteenter', () => { introStart = performance.now(); }, { once: true });
        } else {
            introStart = performance.now();
        }
        if (rafId === null) rafId = requestAnimationFrame(frame);
    })
    .catch((err) => {
        console.error(err);
        hero.dataset.state = 'error';
        status.textContent = tr('loadError');
    });
