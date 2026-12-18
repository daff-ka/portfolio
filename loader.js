/* Loader v4.
   1. Czerwona linia postępu (jak laser) i licznik. Postęp idzie za etapami wczytywania sceny
      (hero data-state: loading → scene → ready); w obrębie etapu płynnie dochodzi do jego progu,
      więc pasek nie stoi, ale też nie "kończy się" przed czasem.
   2. Po wczytaniu linia znika, pojawia się wybór: "Wejdź z dźwiękiem" / "Bez dźwięku".
      Kliknięcie to gest, którego przeglądarka wymaga do odtworzenia dźwięku.
   3. W tej samej sesji (np. po zmianie języka i przeładowaniu) wybór nie jest powtarzany –
      loader znika sam po wczytaniu. Wyjątek: zapamiętany włączony dźwięk – wtedy wybór zostaje,
      bo bez kliknięcia przeglądarka nie pozwoli zagrać (przewijanie nie jest takim gestem).
   Wejście: zdarzenie "siteenter" na document (startuje animacja wejścia i ramka cookies). */

(() => {
    const root = document.documentElement;
    const el = document.querySelector('.loader');
    const hero = document.querySelector('.hero');
    if (!el) { root.classList.remove('is-loading'); return; }

    const name = el.querySelector('.loader__name');
    const CAP = { loading: 0.45, scene: 0.9, ready: 1, error: 1 };
    let shown = 0, raf = 0, done = false;
    let seen = false;
    try { seen = sessionStorage.getItem('entered') === '1'; } catch (e) {}

    const cap = () => CAP[hero ? hero.dataset.state : 'ready'] ?? 1;

    function tick() {
        raf = requestAnimationFrame(tick);
        const target = cap();
        // w obrębie etapu: zbliża się do progu coraz wolniej; po "ready" dobiega szybko
        const k = target >= 1 ? 0.12 : 0.018;
        shown += (target - shown) * k;
        if (target >= 1 && shown > 0.995) shown = 1;
        name.style.setProperty('--p', (shown * 100).toFixed(2) + '%');   // wypełnienie logotypu
        if (shown === 1 && !done) {
            done = true;
            cancelAnimationFrame(raf);
            setTimeout(ready, 250);
        }
    }

    function ready() {
        const soundOn = window.siteSound ? window.siteSound.get() : false;
        if (seen && !soundOn) { enter(); return; }
        el.classList.add('is-ready');                       // linia gaśnie, pojawia się wybór
        // fokus na całym oknie (nie na przycisku) – przycisk zapala się dopiero po najechaniu albo Tab;
        // Enter / spacja i tak wchodzą z dźwiękiem (obsługa klawiszy niżej)
        setTimeout(() => el.focus({ preventScroll: true }), 450);
    }

    function enter(sound) {
        if (typeof sound === 'boolean' && window.siteSound) window.siteSound.set(sound);
        try { sessionStorage.setItem('entered', '1'); } catch (e) {}
        el.classList.add('is-leaving');
        root.classList.remove('is-loading');
        document.dispatchEvent(new CustomEvent('siteenter'));
        setTimeout(() => el.remove(), 900);
    }

    el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sound]');
        if (b) enter(b.dataset.sound === 'on');
    });
    el.addEventListener('keydown', (e) => {
        if (e.target !== el || !el.classList.contains('is-ready')) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enter(true); }
    });

    raf = requestAnimationFrame(tick);
})();
