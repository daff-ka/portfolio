/* Dźwięk v4 – utwór w tle (Artlist) + warstwy generowane w przeglądarce (Web Audio).
   Domyślnie wyłączony; wybór zapamiętany. Przeglądarka pozwala zagrać dopiero po geście użytkownika,
   więc zapamiętane "włączone" startuje przy pierwszym kliknięciu/klawiszu.

   Warstwy (wszystkie ciche, pod obrazem):
   1. tło – niski, ciepły akord (trójkąt + sinus, lekko rozstrojone) przez filtr, który powoli "oddycha";
      każda sekcja ma swój akord, przejście płynne (glissando kilku sekund); im głębiej, tym ciemniej,
   2. przelot – szum przez filtr pasmowy; głośność i barwa idą za prędkością przewijania (nurkowanie),
   3. interakcje – krótkie tyknięcie przy najechaniu na klikalny element, szklany błysk przy przełączeniu
      projektu, dzwonek przy zmianie sekcji, miękkie "puknięcie" przy otwarciu podglądu / formularza,
   4. kryształ (sekcja 5) – rzadkie, wysokie, szklane iskry z pogłosem,
   5. utwór: "Liminal Space" – Theatre of Delays (Artlist; licencja na koncie autora strony). W pętli
      z przenikaniem (dwa odtwarzacze na zmianę), pobierany dopiero po włączeniu dźwięku. Utwór jest
      w a-moll (centrum E) – akordy sekcji i tony interakcji są w tej samej tonacji; akord tła gra
      wtedy dużo ciszej, jako "oddech" pod utworem.

   Podłączenie bez zależności od sceny: zdarzenia DOM (workactive), atrybuty na <html> (data-step,
   klasa cursor-link), klasy is-open na .lightbox i .drawer, przewijanie strony. */

(() => {
    const btn = document.querySelector('.sound-toggle');
    if (!btn) return;
    const root = document.documentElement;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { btn.hidden = true; return; }

    const LABELS = {
        pl: ['Włącz dźwięk', 'Wyłącz dźwięk'],
        en: ['Turn sound on', 'Turn sound off'],
    };
    const store = {
        get() { try { return localStorage.getItem('sound') === 'on'; } catch (e) { return false; } },
        set(v) { try { localStorage.setItem('sound', v ? 'on' : 'off'); } catch (e) {} },
    };

    // akordy sekcji (Hz): ciemne, otwarte brzmienia w a-moll; ostatni (kontakt) jaśniejszy, zawieszony
    const CHORDS = [
        [55.00, 82.41, 110.00, 130.81],   // 01: A1 E2 A2 C3
        [43.65, 65.41, 87.31, 110.00],    // 02: F1 C2 F2 A2
        [73.42, 110.00, 146.83, 174.61],  // 03: D2 A2 D3 F3
        [65.41, 98.00, 130.81, 164.81],   // 04: C2 G2 C3 E3 – próbnik
        [55.00, 82.41, 123.47, 164.81],   // 05: A1 E2 H2 E3 – kontakt
    ];
    const CUTOFF = [560, 460, 420, 380, 520];          // filtr tła: głębiej = ciemniej
    // tylko dźwięki obecne w utworze (A, H, C, E) – bez C♯/F♯, które gryzłyby się z jego C
    const SPARKLE = [1760, 1975.5, 2093, 2637, 3520]; // iskry kryształu
    const CHIME = [880, 987.77, 1046.5, 1318.5, 1760];
    const TRACK = 'audio/liminal-space.mp3';
    // TEST: ?solo=laser w adresie – słychać tylko wiązkę (bez utworu, tła, przelotu i dźwięków interakcji)
    const SOLO_LASER = new URLSearchParams(location.search).get('solo') === 'laser';
    const XFADE = 8;                                   // przenikanie końca utworu w początek [s]
    const MUSIC_GAIN = 0.3, PAD_WITH_MUSIC = 0.16;   // utwór ok. 3 dB ciszej niż w pierwszej wersji

    let ctx = null, master, dry, wet, pad, padFilter, voices = [], wind, windFilter, step = +(root.dataset.step || 0);
    let music = null, players = null, active = 0, crossing = false;
    let laser = null, laserFilter = null, crackleBuf = null, crackleAt = 0;   // dźwięk czerwonej wiązki

    function playMusic() {
        if (!players) return;
        const p = players[active];
        if (p.el.paused) {
            p.g.gain.setTargetAtTime(1, ctx.currentTime, 0.8);
            p.el.play().catch(() => {});
        }
    }
    function pauseMusic() {
        if (players) players.forEach((p) => p.el.pause());
    }
    // pętla: kilka sekund przed końcem drugi odtwarzacz startuje od zera i przejmuje dźwięk
    function loopMusic() {
        if (!players || crossing) return;
        const a = players[active];
        if (!a.el.duration || a.el.currentTime < a.el.duration - XFADE) return;
        crossing = true;
        const b = players[1 - active];
        const t = ctx.currentTime;
        b.el.currentTime = 0;
        b.el.play().catch(() => {});
        b.g.gain.cancelScheduledValues(t); b.g.gain.setValueAtTime(0, t); b.g.gain.linearRampToValueAtTime(1, t + XFADE);
        a.g.gain.cancelScheduledValues(t); a.g.gain.setValueAtTime(a.g.gain.value, t); a.g.gain.linearRampToValueAtTime(0, t + XFADE);
        setTimeout(() => { a.el.pause(); crossing = false; }, XFADE * 1000 + 200);
        active = 1 - active;
    }
    let on = false, wantOn = store.get(), raf = 0, lastY = scrollY, lastT = 0, speed = 0, sparkleAt = 0;

    /* ---------- budowa grafu ---------- */
    function impulse(seconds = 3.2, decay = 2.6) {
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const d = buf.getChannelData(c);
            for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
        }
        return buf;
    }
    function noiseBuffer(seconds = 2) {
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let b = 0;
        for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; } // ciemniejszy szum
        return buf;
    }
    function noiseWhite(seconds) {
        const len = Math.floor(ctx.sampleRate * seconds);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        return buf;
    }
    // jeden trzask wiązki: bardzo krótki, nieregularny impuls szumu (niestabilny kryształ)
    function crackle(level) {
        if (!crackleBuf) return;
        const t = ctx.currentTime;
        const src = ctx.createBufferSource(); src.buffer = crackleBuf;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
        bp.frequency.value = 1800 + Math.random() * 2200;
        const g = ctx.createGain();
        const len = 0.02 + Math.random() * 0.07;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(level * (0.5 + Math.random()), t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        src.connect(bp).connect(g).connect(dry);
        src.start(t, Math.random() * 0.15, len + 0.02);
    }
    function lfo(freq, depth, target) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = freq; g.gain.value = depth;
        o.connect(g).connect(target); o.start();
    }

    function build() {
        ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.ratio.value = 3;
        master = ctx.createGain(); master.gain.value = 0;
        master.connect(comp).connect(ctx.destination);
        dry = ctx.createGain(); dry.connect(master);
        const verb = ctx.createConvolver(); verb.buffer = impulse();
        wet = ctx.createGain(); wet.gain.value = 0.9;
        verb.connect(wet).connect(master);
        dry.verb = verb;

        // 1. tło
        padFilter = ctx.createBiquadFilter();
        padFilter.type = 'lowpass'; padFilter.Q.value = 0.6; padFilter.frequency.value = CUTOFF[step] || 480;
        lfo(0.045, 140, padFilter.frequency);                         // filtr powoli "oddycha"
        pad = ctx.createGain(); pad.gain.value = SOLO_LASER ? 0 : 0.55;
        padFilter.connect(pad);
        pad.connect(dry); pad.connect(verb);
        voices = CHORDS[step].map((f, i) => {
            const g = ctx.createGain(); g.gain.value = i === 0 ? 0.09 : 0.06;
            const a = ctx.createOscillator(), b = ctx.createOscillator();
            a.type = 'triangle'; b.type = 'sine';
            a.frequency.value = f; b.frequency.value = f;
            a.detune.value = -5; b.detune.value = 6;
            lfo(0.03 + i * 0.011, 4, a.detune);                        // delikatne falowanie stroju
            a.connect(g); b.connect(g); g.connect(padFilter);
            a.start(); b.start();
            return [a, b];
        });

        // 5. utwór w tle – dwa odtwarzacze na zmianę (przenikanie w pętli). Tworzone od razu, w chwili
        //    kliknięcia (build() woła start() z gestu): iPhone pozwala uruchomić odtwarzanie tylko w geście,
        //    więc odtwarzacze "odblokowujemy" tu (play), a nie po pobraniu pliku, jak wcześniej.
        music = ctx.createGain(); music.gain.value = SOLO_LASER ? 0 : MUSIC_GAIN;
        music.connect(master);
        players = [0, 1].map(() => {
            const el = new Audio(TRACK);
            el.preload = 'auto';
            el.playsInline = true;
            const g = ctx.createGain(); g.gain.value = 0;
            ctx.createMediaElementSource(el).connect(g).connect(music);
            return { el, g };
        });
        // drugi odtwarzacz (do przenikania w pętli) też odblokowany w geście – zagra i od razu się zatrzyma
        const p2 = players[1].el.play();
        if (p2 && p2.then) p2.then(() => players[1].el.pause()).catch(() => {});
        if (!SOLO_LASER) pad.gain.setTargetAtTime(PAD_WITH_MUSIC, ctx.currentTime, 2);   // akord tła ustępuje utworowi

        // 6. wiązka lasera – charakter niestabilnego miecza świetlnego (synteza od zera, bez nagrań z filmu):
        //    niski, "dwusilnikowy" szum: dwie piły ok. E1 (41 Hz, centrum tonacji utworu) lekko rozstrojone – wolne pulsowanie
        //    różnicy tonów; ciemny filtr; wysokość lekko pływa; do tego nieregularne trzaski (crackle()).
        laserFilter = ctx.createBiquadFilter();
        laserFilter.type = 'lowpass'; laserFilter.frequency.value = 220; laserFilter.Q.value = 2.2;
        laser = ctx.createGain(); laser.gain.value = 0.025;
        const lz1 = ctx.createOscillator(), lz2 = ctx.createOscillator(), lz3 = ctx.createOscillator(), lzMix = ctx.createGain();
        lz1.type = 'sawtooth'; lz1.frequency.value = 41.2;
        lz2.type = 'sawtooth'; lz2.frequency.value = 41.9;          // różnica ~0,7 Hz = wolne "wah-wah"
        lz3.type = 'triangle'; lz3.frequency.value = 82.4;          // E2 – słychać go także na małych głośnikach
        lzMix.gain.value = 0.45;
        lz1.connect(lzMix); lz2.connect(lzMix); lz3.connect(lzMix);
        lfo(0.37, 7, lz1.detune); lfo(0.53, 9, lz2.detune);         // wysokość lekko pływa
        const trem = ctx.createGain(); trem.gain.value = 0.9;
        lfo(11, 0.08, trem.gain);                                    // drobne drżenie
        lfo(0.11, 50, laserFilter.frequency);
        // więcej basu: podbicie dołu (półka +8 dB poniżej ok. 90 Hz) i czysty sinus E1 pod spodem
        const lowShelf = ctx.createBiquadFilter();
        lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 90; lowShelf.gain.value = 8;
        const sub = ctx.createOscillator(), subG = ctx.createGain();
        sub.type = 'sine'; sub.frequency.value = 41.2;
        subG.gain.value = 0.55;
        lfo(0.6, 0.12, subG.gain);                                   // sub lekko faluje razem z "wah-wah"
        sub.connect(subG).connect(lowShelf);
        lzMix.connect(trem).connect(laserFilter).connect(lowShelf).connect(laser);
        laser.connect(dry); laser.connect(verb);
        lz1.start(); lz2.start(); lz3.start(); sub.start();
        // trzaski: krótkie impulsy szumu przez filtr pasmowy (2–4 kHz), osobny bufor
        crackleBuf = noiseWhite(0.25);

        // 2. przelot
        const n = ctx.createBufferSource(); n.buffer = noiseBuffer(); n.loop = true;
        windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.Q.value = 0.9; windFilter.frequency.value = 380;
        lfo(0.07, 90, windFilter.frequency);
        wind = ctx.createGain(); wind.gain.value = 0.012;
        n.connect(windFilter).connect(wind);
        wind.connect(dry); wind.connect(verb);
        n.start();
    }

    /* ---------- dźwięki zdarzeń ---------- */
    function ping(freq, { gain = 0.03, attack = 0.004, decay = 1.2, type = 'sine', send = 0.7, at = 0 } = {}) {
        if (!on || SOLO_LASER) return;
        const t = ctx.currentTime + at;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(gain, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        o.connect(g);
        const d = ctx.createGain(); d.gain.value = 1 - send; g.connect(d).connect(dry);
        const w = ctx.createGain(); w.gain.value = send; g.connect(w).connect(dry.verb);
        o.start(t); o.stop(t + attack + decay + 0.05);
    }
    const pick = (a) => a[Math.floor(Math.random() * a.length)];

    let tickAt = 0;
    function tick() {                       // najechanie: bardzo krótkie, wysokie tyknięcie
        const now = performance.now();
        if (now - tickAt < 60) return;
        tickAt = now;
        ping(2600 * (0.97 + Math.random() * 0.06), { gain: 0.018, attack: 0.002, decay: 0.07, send: 0.25 });
    }
    let glintAt = 0;
    function glint() {                      // przełączenie projektu: szklany błysk z trzech tonów
        const now = performance.now();
        if (now - glintAt < 120) return;
        glintAt = now;
        const base = pick(CHIME);
        ping(base, { gain: 0.022, decay: 1.4 });
        ping(base * 1.5, { gain: 0.014, decay: 1.1, at: 0.045 });
        ping(base * 2, { gain: 0.009, decay: 0.9, at: 0.09 });
    }
    function chime(s) {                     // zmiana sekcji: niski dzwonek w tonacji nowego akordu
        const f = CHORDS[s][0] * 8;
        ping(f, { gain: 0.03, decay: 3.2, send: 0.85 });
        ping(f * 1.5, { gain: 0.016, decay: 2.6, send: 0.9, at: 0.08 });
    }
    function thump() {                      // otwarcie podglądu / formularza
        if (!on || SOLO_LASER) return;
        const t = ctx.currentTime;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(55, t + 0.22);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.09, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g).connect(dry);
        o.start(t); o.stop(t + 0.4);
        ping(1320, { gain: 0.008, decay: 0.5, send: 0.9, at: 0.02 });
    }

    function setStep(s) {
        if (s === step || !CHORDS[s]) return;
        step = s;
        if (!ctx) return;
        const t = ctx.currentTime;
        voices.forEach(([a, b], i) => {
            a.frequency.setTargetAtTime(CHORDS[s][i], t, 1.1);     // glissando ok. 3–4 s
            b.frequency.setTargetAtTime(CHORDS[s][i], t, 1.1);
        });
        padFilter.frequency.setTargetAtTime(CUTOFF[s], t, 1.5);
        chime(s);
    }

    /* ---------- pętla: przewijanie i iskry kryształu ---------- */
    function loop(now) {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.1, (now - (lastT || now)) / 1000) || 0.016;
        lastT = now;
        const v = Math.abs(scrollY - lastY) / Math.max(dt, 1e-3) / innerHeight; // ekrany na sekundę
        lastY = scrollY;
        speed += (Math.min(v, 3) - speed) * Math.min(1, dt * 5);
        loopMusic();
        if (laser) {
            laser.gain.setTargetAtTime(0.025 + speed * 0.04, ctx.currentTime, 0.12);   // wiązka: łącznie −6 dB względem wersji „głośniej”
            laserFilter.frequency.setTargetAtTime(220 + speed * 340, ctx.currentTime, 0.15);
            // trzaski: rzadkie w spoczynku, gęstsze przy przewijaniu (wiązka "przeciążona"); czasem seria
            if (now > crackleAt) {
                const burst = Math.random() < 0.3 ? 2 + Math.floor(Math.random() * 3) : 1;
                for (let i = 0; i < burst; i++) setTimeout(() => on && crackle(0.015 + speed * 0.015), i * (25 + Math.random() * 40));
                crackleAt = now + (900 + Math.random() * 2600) / (1 + speed * 4);
            }
        }
        const t = ctx.currentTime;
        wind.gain.setTargetAtTime(SOLO_LASER ? 0 : 0.012 + speed * 0.06, t, 0.08);
        windFilter.Q.setTargetAtTime(0.9 + speed * 0.6, t, 0.1);
        // kryształ: rzadkie iskry tylko w sekcji 5
        if (step === 4 && now > sparkleAt) {
            sparkleAt = now + 450 + Math.random() * 1400;
            ping(pick(SPARKLE) * (Math.random() < 0.3 ? 2 : 1), { gain: 0.008 + Math.random() * 0.006, attack: 0.003, decay: 1.6, send: 0.9 });
        }
    }

    /* ---------- włączanie ---------- */
    function start() {
        // iPhone: bez tego przełącznik wyciszenia z boku telefonu wycisza dźwięk strony (Web Audio);
        // tryb "playback" gra jak odtwarzacz muzyki – mimo przełącznika (Safari 16.4+ / iOS 17+)
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
        if (!ctx) build();
        if (ctx.state === 'suspended') ctx.resume();
        // iPhone: krótki, cichy bufor zagrany w geście odblokowuje wyjście Web Audio
        try {
            const b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource();
            src.buffer = b; src.connect(ctx.destination); src.start(0);
        } catch (e) {}
        away = false; clearTimeout(awayTimer);
        on = true;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(1, t + 1.8);          // łagodne wejście
        lastY = scrollY; lastT = 0;
        playMusic();
        if (!raf) raf = requestAnimationFrame(loop);
        btn.classList.add('is-playing');
    }
    function stop() {
        on = false;
        btn.classList.remove('is-playing');
        if (!ctx) return;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + 0.6);
        setTimeout(() => { if (!on) { pauseMusic(); ctx.suspend(); cancelAnimationFrame(raf); raf = 0; } }, 700);
    }
    function label() {
        const lang = (root.lang || 'pl').slice(0, 2);
        const text = (LABELS[lang] || LABELS.pl)[wantOn ? 1 : 0];
        btn.setAttribute('aria-label', text);
        const tip = btn.querySelector('.sound-toggle__tip');
        if (tip) tip.textContent = text;
        btn.setAttribute('aria-pressed', String(wantOn));
    }
    function setWanted(v) {
        wantOn = !!v;
        store.set(wantOn);
        label();
        if (wantOn) start(); else stop();
    }
    btn.addEventListener('click', () => setWanted(!wantOn));
    // loader: wybór "z dźwiękiem / bez dźwięku" (kliknięcie = gest, więc dźwięk może od razu wystartować)
    window.siteSound = { set: setWanted, get: () => wantOn };
    label();
    document.addEventListener('langchange', label);

    // zapamiętane "włączone": start przy pierwszym geście (wymóg przeglądarki)
    if (wantOn) {
        const first = (e) => {
            if (e.target.closest && e.target.closest('.sound-toggle')) return; // kliknięcie w przełącznik obsługuje się samo
            for (const t of GESTURES) removeEventListener(t, first, true);
            if (wantOn && !on) start();
        };
        // zdarzenia, które przeglądarki uznają za gest pozwalający zagrać (touchend – telefony)
        const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];
        for (const t of GESTURES) addEventListener(t, first, true);
    }

    // karta w tle / zminimalizowana aplikacja: cisza.
    // Nagłe ctx.suspend() ucina falę w połowie (trzask), a iPhone potrafi jeszcze chwilę grać
    // zamrożoną stronę (zacinanie). Dlatego: najpierw szybkie wyciszenie na wątku audio, potem pauza.
    let away = false, awayTimer = 0;
    function goAway() {
        if (away || !ctx || !on) return;
        away = true;
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + 0.08);
        clearTimeout(awayTimer);
        awayTimer = setTimeout(() => { if (away) { pauseMusic(); ctx.suspend(); } }, 120);
    }
    function comeBack() {
        if (!away) return;
        away = false;
        clearTimeout(awayTimer);
        if (!ctx || !on) return;
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
        ctx.resume().catch(() => {});   // iPhone: po powrocie kontekst bywa "interrupted"
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(0, t);
        master.gain.linearRampToValueAtTime(1, t + 1.2);
        playMusic();
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) goAway(); else comeBack(); });
    addEventListener('pagehide', goAway);
    addEventListener('pageshow', () => { if (!document.hidden) comeBack(); });
    addEventListener('blur', () => { if (document.hidden) goAway(); });

    /* ---------- podpięcie pod stronę ---------- */
    new MutationObserver(() => {
        setStep(+(root.dataset.step || 0));
    }).observe(root, { attributes: true, attributeFilter: ['data-step'] });

    let linkWas = root.classList.contains('cursor-link');
    new MutationObserver(() => {                                    // ekran z pracami, kafle Próbnika
        const now = root.classList.contains('cursor-link');
        if (now && !linkWas) tick();
        linkWas = now;
    }).observe(root, { attributes: true, attributeFilter: ['class'] });

    document.querySelectorAll('.work-row, .hero__talk, .talk__social, .sec-nav a, .lang-quiet button').forEach((el) => {
        el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tick(); });
    });
    document.addEventListener('workactive', glint);

    document.querySelectorAll('.lightbox, .drawer').forEach((el) => {
        let was = el.classList.contains('is-open');
        new MutationObserver(() => {
            const now = el.classList.contains('is-open');
            if (now && !was) thump();
            was = now;
        }).observe(el, { attributes: true, attributeFilter: ['class'] });
    });
})();
