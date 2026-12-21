/* ---------- Zgoda na Microsoft Clarity (ramka cookies, v4) ----------
   Na wzór Kortowni. Clarity ładuje się dopiero po „Akceptuję”. Decyzja zostaje w localStorage
   („consent”: granted / denied); „Ustawienia cookies” w stopce pokazuje ramkę ponownie.
   Ramka pojawia się dopiero po wczytaniu sceny (nie zasłania startu strony), jako mała karta w rogu. */

const CLARITY_ID = 'TWOJE_ID_CLARITY'; // ZAŚLEPKA: ID projektu z clarity.microsoft.com → Settings → Overview
const CONSENT_KEY = 'consent';

(() => {
    const root = document.documentElement;
    const TEXT = {
        pl: {
            label: 'Pliki cookies',
            //   wiąże jednoliterowe słowa z następnym i półpauzę z poprzednim (polska typografia)
            text: 'Za Twoją zgodą używam plików cookies do statystyk – żeby sprawdzić, jak korzystasz ze strony i co mogę w niej poprawić. Statystyki nie zapisują tego, co wpisujesz w formularzu. Szczegóły w',
            link: 'polityce prywatności',
            accept: 'Akceptuję',
            decline: 'Odrzucam',
        },
        en: {
            label: 'Cookies',
            text: 'With your consent I use cookies for analytics – to see how you use the site and what I can improve. Analytics never record what you type in the form. Details in the',
            link: 'privacy policy',
            accept: 'Accept',
            decline: 'Decline',
        },
    };

    let loaded = false;
    function loadClarity() {
        if (loaded || !/^[a-z0-9]{6,}$/i.test(CLARITY_ID) || CLARITY_ID === 'TWOJE_ID_CLARITY') return;
        loaded = true;
        (function (c, l, a, r, i, t, y) {
            c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
            t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
            y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
        })(window, document, 'clarity', 'script', CLARITY_ID);
    }
    function signal(granted) {
        if (!window.clarity) return;
        window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: granted ? 'granted' : 'denied' });
        if (!granted) window.clarity('consent', false); // wycofanie zgody: Clarity usuwa swoje cookies
    }
    const read = () => { try { return localStorage.getItem(CONSENT_KEY); } catch (e) { return null; } };
    const save = (v) => { try { localStorage.setItem(CONSENT_KEY, v); } catch (e) {} };

    const box = document.createElement('section');
    box.className = 'consent';
    box.setAttribute('aria-labelledby', 'consent-title');
    box.hidden = true;
    box.innerHTML = `
        <h2 class="consent__title" id="consent-title"></h2>
        <p class="consent__text"><span></span>&nbsp;<a href="polityka-prywatnosci.html#cookies"></a>.</p>
        <div class="consent__actions">
            <button class="consent__btn consent__btn--main" type="button" data-consent="granted"></button>
            <button class="consent__btn" type="button" data-consent="denied"></button>
        </div>`;
    document.body.append(box);

    function fill() {
        const lang = (root.lang || 'pl').slice(0, 2) === 'en' ? 'en' : 'pl';
        const t = TEXT[lang];
        box.querySelector('.consent__title').textContent = t.label;
        box.querySelector('.consent__text span').textContent = t.text;
        const a = box.querySelector('.consent__text a');
        a.textContent = t.link;
        a.href = 'polityka-prywatnosci.html#' + (lang === 'en' ? 'cookies-en' : 'cookies');
        box.querySelector('[data-consent="granted"]').textContent = t.accept;
        box.querySelector('[data-consent="denied"]').textContent = t.decline;
    }
    fill();
    document.addEventListener('langchange', fill);

    let opener = null;
    function show(focus) {
        opener = focus ? document.activeElement : null;
        box.hidden = false;
        requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('is-open')));
        if (focus) box.querySelector('[data-consent="granted"]').focus();
    }
    function decide(value) {
        save(value);
        box.classList.remove('is-open');
        setTimeout(() => { box.hidden = true; }, 400);
        if (value === 'granted') { loadClarity(); signal(true); } else signal(false);
        if (opener && opener.isConnected) opener.focus();
    }
    box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-consent]');
        if (b) decide(b.dataset.consent);
    });
    document.addEventListener('click', (e) => {
        if (e.target.closest('[data-consent-open]')) { e.preventDefault(); show(true); }
    });

    const saved = read();
    if (saved === 'granted') { loadClarity(); signal(true); return; }
    if (saved === 'denied') return;

    // pierwsza wizyta: z loaderem – po wejściu na stronę; bez niego – po wczytaniu sceny albo po chwili
    if (document.querySelector('.loader') && root.classList.contains('is-loading')) {
        document.addEventListener('siteenter', () => setTimeout(() => show(false), 1600), { once: true });
        return;
    }
    const hero = document.querySelector('.hero');
    const later = () => setTimeout(() => show(false), 1400);
    if (!hero || hero.dataset.state === 'ready' || hero.dataset.state === 'error') { later(); return; }
    const mo = new MutationObserver(() => {
        if (hero.dataset.state === 'ready' || hero.dataset.state === 'error') { mo.disconnect(); later(); }
    });
    mo.observe(hero, { attributes: true, attributeFilter: ['data-state'] });
    setTimeout(() => { if (box.hidden && !read()) { mo.disconnect(); show(false); } }, 12000); // zapas, gdyby scena się nie wczytała
})();
