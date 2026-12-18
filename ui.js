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
        if (on) setTimeout(() => form.querySelector('input[name="name"]').focus(), 350);
        else cta.focus();
    };
    cta.addEventListener('click', (e) => { e.preventDefault(); open(!drawer.classList.contains('is-open')); });
    drawer.querySelector('.drawer__close').addEventListener('click', () => open(false));
    drawer.addEventListener('click', (e) => { if (e.target === drawer) open(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('is-open')) open(false); });
    form.addEventListener('submit', (e) => {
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
        const body = `${f.get('msg')}\n\n—\n${f.get('name')}\n${f.get('email')}`;
        location.href = `mailto:dawidkulaga.pl@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    });
})();
