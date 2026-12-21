/* Wspólne elementy interfejsu v4 (portfolio i polityka prywatności): kursor rysowany przez stronę
   i szuflada z formularzem "Napisz do mnie". */
// Kursor: kropka idzie dokładnie za myszą, obwódka podąża z lekką bezwładnością.
// Nad linkami, przyciskami, wierszami projektów i ekranem z pracami (klasa cursor-link) obwódka rośnie.
(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const root = document.documentElement;
    const el = document.querySelector('.cursor');
    const dot = el.querySelector('.cursor__dot'), ring = el.querySelector('.cursor__ring');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.classList.add('has-cursor');
    let x = -100, y = -100, rx = x, ry = y, overLink = false;
    const setHover = () => el.classList.toggle('is-hover', overLink || root.classList.contains('cursor-link'));
    addEventListener('pointermove', (e) => {
        x = e.clientX; y = e.clientY;
        el.classList.add('is-live');
        overLink = !!e.target.closest('a, button, .work-row');
        setHover();
    }, { passive: true });
    addEventListener('pointerdown', () => el.classList.add('is-down'));
    addEventListener('pointerup', () => el.classList.remove('is-down'));
    document.addEventListener('pointerleave', () => el.classList.remove('is-live'));
    // ekran z pracami w scenie 3D ustawia klasę cursor-link (app.js) – reagujemy od razu
    new MutationObserver(setHover).observe(root, { attributes: true, attributeFilter: ['class'] });
    const tick = () => {
        const k = calm ? 1 : 0.2;
        rx += (x - rx) * k; ry += (y - ry) * k;
        dot.style.transform = `translate(${x}px, ${y}px)`;
        ring.style.transform = `translate(${rx}px, ${ry}px)`;
        requestAnimationFrame(tick);
    };
    tick();
})();

// szuflada formularza: otwiera ją przycisk "Napisz do mnie"; zamyka ×, Esc, klik obok
(() => {
    const root = document.documentElement;
    const drawer = document.querySelector('.drawer');
    const form = drawer.querySelector('form');
    const cta = document.querySelector('.hero__talk');
    const open = (on) => {
        drawer.classList.toggle('is-open', on);
        drawer.setAttribute('aria-hidden', String(!on));
        root.classList.toggle('drawer-open', on);
        if (on) setTimeout(() => (form.classList.contains('is-sent') ? done : form.querySelector('input[name="name"]')).focus(), 350);
        else { cta.focus(); if (form.classList.contains('is-sent')) setTimeout(resetDone, 400); }
    };
    cta.addEventListener('click', (e) => { e.preventDefault(); open(!drawer.classList.contains('is-open')); });
    drawer.querySelector('.drawer__close').addEventListener('click', () => open(false));
    drawer.addEventListener('click', (e) => { if (e.target === drawer) open(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('is-open')) open(false); });
    // Wysyłka: Web3Forms (wiadomość trafia prosto na skrzynkę, bez wychodzenia ze strony).
    // Bez klucza – dawny sposób: gotowa wiadomość w programie pocztowym (mailto).
    const WEB3FORMS_KEY = 'dc6235d3-0316-41e2-9da1-6fe722562171'; // klucz z web3forms.com (publiczny z założenia; wiadomości idą na alias dawidkulaga.pl+formularz@gmail.com)
    const MAIL = 'dawidkulaga.pl@gmail.com';
    const t = (k) => (window.I18N ? window.I18N.t(k) : k);
    const send = form.querySelector('button[type="submit"]');
    let busy = false;
    const sendLabel = send.querySelector('[data-i18n]');
    const status = form.querySelector('.drawer__status');
    const note = form.querySelector('.drawer__note');
    if (WEB3FORMS_KEY && note) { note.dataset.i18n = 'v4.form.noteDirect'; note.textContent = t('v4.form.noteDirect'); }
    // po wysłaniu: zamiast pól formularza potwierdzenie (fokus na nim – czytnik ekranu odczyta nagłówek)
    const done = form.querySelector('.drawer__done');
    const showDone = (email) => {
        done.querySelector('.drawer__done-text').textContent = t('v4.form.doneText').replace('{email}', email);
        form.classList.add('is-sent');
        done.hidden = false;
        done.focus();
    };
    function resetDone() {
        form.classList.remove('is-sent');
        done.hidden = true;
    }
    done.addEventListener('click', (e) => {
        const b = e.target.closest('[data-done]');
        if (!b) return;
        if (b.dataset.done === 'close') open(false);
        else { resetDone(); form.querySelector('input[name="name"]').focus(); }
    });
    const setStatus = (kind, html) => {
        status.hidden = !kind;
        status.setAttribute('role', kind === 'error' ? 'alert' : 'status');   // błąd ogłaszany od razu
        status.className = 'drawer__status' + (kind ? ' is-' + kind : '');
        status.innerHTML = html || '';
    };
    form.addEventListener('input', () => { if (!status.hidden && status.classList.contains('is-error')) setStatus(null); });
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(form);
        let ok = true;
        form.querySelectorAll('[required]').forEach((el) => {
            const bad = !el.value.trim() || (el.type === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value));
            el.closest('.drawer__field').classList.toggle('is-invalid', bad);
            if (bad) ok = false;
        });
        if (!ok) { form.querySelector('.is-invalid input, .is-invalid textarea').focus(); return; }
        const subject = `${f.get('topic')} – ${f.get('name')}`;
        if (!WEB3FORMS_KEY) {
            const body = `${f.get('msg')}\n\n–\n${f.get('name')}\n${f.get('email')}`;
            location.href = `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            return;
        }
        if (f.get('botcheck') || busy) return;              // pułapka na boty (ukryte pole) / wysyłka w toku
        busy = true;
        send.setAttribute('aria-disabled', 'true');   // nie disabled – fokus zostaje na przycisku
        sendLabel.textContent = t('v4.form.sending');
        setStatus(null);
        try {
            const res = await fetch('https://api.web3forms.com/submit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                    access_key: WEB3FORMS_KEY,
                    subject: 'Portfolio: ' + subject,
                    from_name: f.get('name'),
                    name: f.get('name'),
                    email: f.get('email'),
                    topic: f.get('topic'),
                    message: f.get('msg'),
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data.message || res.status);
            const email = f.get('email');
            form.reset();
            showDone(email);
        } catch (err) {
            setStatus('error', t('v4.form.error').replace('{mail}', `<a href="mailto:${MAIL}">${MAIL}</a>`));
        } finally {
            busy = false;
            send.removeAttribute('aria-disabled');
            sendLabel.textContent = t('v4.form.send');
        }
    });
})();
