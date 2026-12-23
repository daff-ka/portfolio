/* PL / EN – tłumaczenia i przełącznik języka.
   Zwykły (nie modułowy) skrypt na końcu <body>: podmienia teksty zanim strona się wyrenderuje,
   więc nie ma mignięcia złego języka. Elementy oznaczone:
     data-i18n="klucz"            → textContent
     data-i18n-html="klucz"       → innerHTML (nagłówek z mieszanymi krojami)
     data-i18n-attr="atrybut:klucz[,atrybut:klucz]" → atrybuty (aria-label, alt…) */
(function () {
    var STRINGS = {
        pl: {
            title: 'Dawid Kułaga – projektowanie UI/UX',
            'nav.projects': 'Projekty',
            'nav.about': 'O mnie',
            'nav.lab': 'Próbnik',
            'nav.contact': 'Kontakt',
            'nav.main': 'Główna nawigacja',
            'nav.home': 'Dawid Kułaga – strona główna',
            cta: 'Napisz do mnie',
            'menu.open': 'Otwórz menu',
            'menu.close': 'Zamknij menu',
            'theme.toLight': 'Przełącz na jasny motyw',
            'theme.toDark': 'Przełącz na ciemny motyw',
            'lang.label': 'Język strony',
            heading:
                '<span class="line"><span class="line__in"><span class="t-sans">Interfejsy,</span> <em>które da się</em></span></span>' +
                '<span class="line"><span class="line__in"><span class="t-sans">zrozumieć</span> <span class="t-mark">bez instrukcji</span></span></span>',
            'heading.plain': 'Interfejsy, które da się zrozumieć bez instrukcji',
            lead: 'Projektuję produkty cyfrowe – od pierwszych szkiców po dopracowany interfejs. Zobacz, nad czym pracuję i jak to robię.',
            trusted: 'Zaufali mi:',
            scroll: 'Przewiń',
            'v4.heading':
                '<span class="line"><span class="line__in">Dawid Kułaga – interfejsy</span></span>' +
                '<span class="line"><span class="line__in">od pierwszych badań</span></span>' +
                '<span class="line"><span class="line__in">po gotowy produkt.</span></span>',
            'v4.s1.label': 'Multidyscyplinarny projektant',
            'v4.s1.title': '<span class="line"><span class="line__in">Projektuję i&nbsp;rozwijam produkty cyfrowe.</span></span>',
            'v4.toc': 'Sekcje',
            'v4.work.label': 'Projekty',
            'v4.work.visit': 'Odwiedź stronę',
            'v4.skills.label': 'Kompetencje',
            'v4.skills.title': 'Narzędzia przyspieszają pracę.<br>O jakości decyduje warsztat.',
            'v4.skills.line': 'Wykorzystuję narzędzia AI, żeby szybciej przejść od szkicu do działającego prototypu. Dzięki temu pomysły sprawdzam wcześnie – zanim pochłoną czas i budżet.',
            'v4.skills.n1': 'Typografia i layout',
            'v4.skills.d1': 'Hierarchia, rytm i czytelność – z doświadczeniem w projektowaniu graficznym.',
            'v4.skills.n2': 'Dostępność (WCAG)',
            'v4.skills.d2': 'Audyty kontrastu, obsługi klawiaturą i czytników ekranu.',
            'v4.skills.n3': 'Audyt UX/UI',
            'v4.skills.d3': 'Analiza ścieżek użytkownika – konkretne rekomendacje zamiast ogólników.',
            'v4.skills.n4': 'Branding i komunikacja',
            'v4.skills.d4': 'Spójny system wizualny i język – od logo po interfejs.',
            'v4.skills.n5': 'Projekt i wdrożenie',
            'v4.skills.d5': 'Od koncepcji po gotowy produkt – z dbałością o detale na każdym etapie.',
            'v4.skills.n6': 'Motion i 3D',
            'v4.skills.d6': 'Animacje i motion design, interakcje i dźwięk w interfejsie, prezentacje produktów i 3D.',
            'v4.work.m1': 'Biblioteka wiedzy · UX, UI, wdrożenie',
            'v4.work.m2': 'Platforma do zarządzania domenami · UI/UX',
            'v4.work.m3': 'Strona szkoły tenisa · UI, wdrożenie',
            'v4.work.m4': 'Aplikacja webowa · UI, wdrożenie',
            'v4.work.code': 'Kod na GitHubie',
            'v4.work.partners': 'Współpracowałem też z',
            'v4.lab.label': 'Próbnik',
            'v4.lab.title': 'Po godzinach',
            'v4.lab.line': 'Eksperymenty, szkice i szybkie shoty – bez briefu i\u00a0deadline’u.',
            'v4.lab.close': 'Zamknij podgląd',
            'v4.talk.label': 'Porozmawiajmy',
            'v4.form.title': 'Napisz do mnie',
            'v4.form.lead': 'Opowiedz krótko o projekcie – odpiszę w ciągu 1–2\u00a0dni.',
            'v4.form.topic': 'Czego dotyczy',
            'v4.form.t1': 'Nowy projekt',
            'v4.form.t2': 'Współpraca',
            'v4.form.t3': 'Coś innego',
            'v4.form.name': 'Imię',
            'v4.form.email': 'E-mail',
            'v4.form.msg': 'Wiadomość',
            'v4.form.send': 'Wyślij wiadomość',
            'v4.form.close': 'Zamknij formularz',
            'v4.form.note': 'Wysyłka otworzy Twój program pocztowy z gotową wiadomością.',
            'v4.form.noteDirect': 'Wiadomość trafi prosto na moją skrzynkę.',
            'v4.form.sending': 'Wysyłanie…',
            'v4.form.doneTitle': 'Wiadomość wysłana',
            'v4.form.doneText': 'Dzięki! Odpowiedź przyjdzie na adres {email}.',
            'v4.form.doneClose': 'Zamknij',
            'v4.form.doneAgain': 'Napisz kolejną wiadomość',
            'v4.form.error': 'Nie udało się wysłać. Spróbuj ponownie albo napisz na {mail}.',
            'v4.talk.status': 'Chętnie porozmawiam o dobrym pomyśle',
            'v4.talk.claim': 'Zróbmy coś <span class="talk__soft">razem.</span>',
            'v4.talk.rights': 'Wszelkie prawa zastrzeżone',
            'v4.talk.privacy': 'Polityka prywatności',
            'v4.talk.cookies': 'Ustawienia cookies',
            'legal.back': 'Wróć do portfolio',
            'loader.sound': 'Wejdź z dźwiękiem',
            'loader.mute': 'albo bez dźwięku',
            'loader.hint': 'Dźwięk zmienisz w każdej chwili w prawym górnym rogu.',
            'v4.lab.prev': 'Poprzedni obraz',
            'v4.lab.next': 'Następny obraz',
            'v4.work.open': 'Zobacz projekt',
            'v4.toc.1': 'Wstęp',
            'v4.ch.label': 'O mnie',
            'v4.ch.title': 'Jedna wizja',
            'v4.ch.line': 'Łączę UX, interfejs, ruch i\u00a0interakcje w\u00a0spójną całość – na każdym etapie projektu.',
            loading: 'Wczytywanie modelu…',
            loadError: 'Nie udało się wczytać modelu 3D. Uruchom stronę przez serwer lokalny.',
            'case.eyebrow': 'Wyróżniony projekt',
            'case.lead': 'Słownik terminów i wzorców UI/UX z przykładami zastosowań i notatkami z realnych wdrożeń.',
            'case.role': 'Rola',
            'case.scope': 'Zakres',
            'case.time': 'Czas',
            'case.open': 'Otwórz Heuristikę',
            'case.alt': 'Strona główna Heuristiki: wyszukiwarka terminów i wzorców UI/UX',
            'case.cta': 'Zobacz projekt',
            versions: 'Wersje hero',
        },
        en: {
            title: 'Dawid Kułaga – UI/UX design',
            'nav.projects': 'Projects',
            'nav.about': 'About',
            'nav.lab': 'Playground',
            'nav.contact': 'Contact',
            'nav.main': 'Main navigation',
            'nav.home': 'Dawid Kułaga – home',
            cta: 'Get in touch',
            'menu.open': 'Open menu',
            'menu.close': 'Close menu',
            'theme.toLight': 'Switch to light theme',
            'theme.toDark': 'Switch to dark theme',
            'lang.label': 'Site language',
            heading:
                '<span class="line"><span class="line__in"><span class="t-sans">Interfaces</span> <em>that need</em></span></span>' +
                '<span class="line"><span class="line__in"><span class="t-sans">no</span> <span class="t-mark">instructions</span></span></span>',
            'heading.plain': 'Interfaces that need no instructions',
            lead: 'I design digital products – from the very first sketches to a polished, finished interface. Take a look at what I’m working on and how I\u00a0approach it.',
            trusted: 'Trusted by:',
            scroll: 'Scroll',
            'v4.heading':
                '<span class="line"><span class="line__in">Dawid Kułaga – interface</span></span>' +
                '<span class="line"><span class="line__in">design, from research</span></span>' +
                '<span class="line"><span class="line__in">to finished product.</span></span>',
            'v4.s1.label': 'Multidisciplinary designer',
            'v4.s1.title': '<span class="line"><span class="line__in">I design and develop digital&nbsp;products.</span></span>',
            'v4.toc': 'Sections',
            'v4.work.label': 'Work',
            'v4.work.visit': 'Visit site',
            'v4.skills.label': 'Skills',
            'v4.skills.title': 'Tools speed up the work.<br>Craft decides the quality.',
            'v4.skills.line': 'I use AI tools to get from sketch to a working prototype faster. That way ideas get tested early – before they cost time and budget.',
            'v4.skills.n1': 'Typography and layout',
            'v4.skills.d1': 'Hierarchy, rhythm and legibility – with a background in graphic design.',
            'v4.skills.n2': 'Accessibility (WCAG)',
            'v4.skills.d2': 'Contrast, keyboard and screen reader audits.',
            'v4.skills.n3': 'UX/UI audit',
            'v4.skills.d3': 'User journey analysis – concrete recommendations, not generalities.',
            'v4.skills.n4': 'Branding and communication',
            'v4.skills.d4': 'A consistent visual system and voice – from the logo to the interface.',
            'v4.skills.n5': 'Design and build',
            'v4.skills.d5': 'From concept to finished product – with attention to detail at every stage.',
            'v4.skills.n6': 'Motion and 3D',
            'v4.skills.d6': 'Animation and motion design, interface interactions and sound, product presentations and 3D.',
            'v4.work.m1': 'Knowledge library · UX, UI, development',
            'v4.work.m2': 'Domain management platform · UI/UX',
            'v4.work.m3': 'Tennis school website · UI, development',
            'v4.work.m4': 'Web app · UI, development',
            'v4.work.code': 'Code on GitHub',
            'v4.work.partners': 'Also worked with',
            'v4.lab.label': 'Playground',
            'v4.lab.title': 'After hours',
            'v4.lab.line': 'Experiments, sketches and quick shots – no brief, no\u00a0deadline.',
            'v4.lab.close': 'Close preview',
            'v4.talk.label': 'Let’s talk',
            'v4.form.title': 'Get in touch',
            'v4.form.lead': 'Tell me briefly about your project – I’ll reply within 1–2\u00a0days.',
            'v4.form.topic': 'What’s it about',
            'v4.form.t1': 'New project',
            'v4.form.t2': 'Collaboration',
            'v4.form.t3': 'Something else',
            'v4.form.name': 'Name',
            'v4.form.email': 'Email',
            'v4.form.msg': 'Message',
            'v4.form.send': 'Send message',
            'v4.form.close': 'Close form',
            'v4.form.note': 'Sending opens your email app with the message ready.',
            'v4.form.noteDirect': 'Your message goes straight to my inbox.',
            'v4.form.sending': 'Sending…',
            'v4.form.doneTitle': 'Message sent',
            'v4.form.doneText': 'Thanks! I’ll reply to {email}.',
            'v4.form.doneClose': 'Close',
            'v4.form.doneAgain': 'Send another message',
            'v4.form.error': 'Couldn’t send it. Try again or write to {mail}.',
            'v4.talk.status': 'Always happy to talk about a good idea',
            'v4.talk.claim': 'Ready when <span class="talk__soft">you are.</span>',
            'v4.talk.rights': 'All rights reserved',
            'v4.talk.privacy': 'Privacy policy',
            'v4.talk.cookies': 'Cookie settings',
            'legal.back': 'Back to portfolio',
            'loader.sound': 'Enter with sound',
            'loader.mute': 'or without sound',
            'loader.hint': 'You can change sound anytime in the top right corner.',
            'v4.lab.prev': 'Previous image',
            'v4.lab.next': 'Next image',
            'v4.work.open': 'View project',
            'v4.toc.1': 'Intro',
            'v4.ch.label': 'About',
            'v4.ch.title': 'One vision',
            'v4.ch.line': 'I bring UX, interface, motion and interaction together into one coherent whole – at every stage of the\u00a0project.',
            loading: 'Loading model…',
            loadError: 'Couldn’t load the 3D model. Open the page through a local server.',
            'case.eyebrow': 'Featured project',
            'case.lead': 'A glossary of UI/UX terms and patterns, with usage examples and notes from real projects.',
            'case.role': 'Role',
            'case.scope': 'Scope',
            'case.time': 'Timeline',
            'case.open': 'Open Heuristika',
            'case.alt': 'Heuristika home page: search for UI/UX terms and patterns',
            'case.cta': 'See the project',
            versions: 'Hero versions',
        },
    };

    var root = document.documentElement;
    var lang = null;
    try { lang = localStorage.getItem('lang'); } catch (e) {}
    if (lang !== 'pl' && lang !== 'en') lang = /^pl\b/i.test(navigator.language || '') ? 'pl' : 'en';

    function t(key) { return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.pl[key] || key; }

    function apply() {
        root.lang = lang;
        document.title = t('title');
        document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.dataset.i18n); });
        document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
            el.innerHTML = t(el.dataset.i18nHtml);
            if (el.dataset.i18nLabel) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
        });
        document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
            el.dataset.i18nAttr.split(',').forEach(function (pair) {
                var p = pair.split(':');
                el.setAttribute(p[0].trim(), t(p[1].trim()));
            });
        });
        document.querySelectorAll('.lang-toggle [data-lang]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
        });
    }

    function set(next) {
        if (next === lang) return;
        lang = next;
        try { localStorage.setItem('lang', lang); } catch (e) {}
        apply();
        document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: lang } }));
    }

    document.querySelectorAll('.lang-toggle [data-lang]').forEach(function (b) {
        b.addEventListener('click', function () { set(b.dataset.lang); });
    });

    window.I18N = { t: t, set: set, get lang() { return lang; } };
    apply();

    // Wejście typografii: start, gdy fonty są gotowe (żeby linie nie zmieniały szerokości w trakcie)
    var go = function () { requestAnimationFrame(function () { root.classList.add('is-in'); }); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
    setTimeout(go, 1500); // zabezpieczenie, gdyby fonty się nie wczytały
})();
