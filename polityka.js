/* Tło polityki prywatności: gwiazdy jak w scenie portfolio, ale bez grafiki 3D (strona do czytania).
   Rysowane raz na płótnie (i ponownie po zmianie rozmiaru okna); większość biaława, co któraś czerwona. */
(() => {
    const cv = document.querySelector('.space');
    if (!cv) return;
    const g = cv.getContext('2d');
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    function draw() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = innerWidth, h = innerHeight;
        cv.width = w * dpr; cv.height = h * dpr;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = '#010101';
        g.fillRect(0, 0, w, h);
        // bardzo słaba czerwona poświata u góry – jak w scenie
        const glow = g.createRadialGradient(w * 0.5, -h * 0.2, 0, w * 0.5, -h * 0.2, Math.max(w, h) * 0.8);
        glow.addColorStop(0, 'rgba(120, 12, 8, 0.10)');
        glow.addColorStop(1, 'rgba(120, 12, 8, 0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, w, h);
        seed = 7;
        const n = Math.round((w * h) / 2600);
        for (let i = 0; i < n; i++) {
            const x = rnd() * w, y = rnd() * h, k = rnd();
            const a = 0.25 + Math.pow(rnd(), 3) * 0.75;
            const r = 0.4 + Math.pow(rnd(), 4) * 1.1;
            g.fillStyle = k < 0.07 ? `rgba(255, 90, 75, ${a})` : `rgba(255, 246, 236, ${a})`;
            g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        }
    }
    draw();
    let t = 0;
    addEventListener('resize', () => { clearTimeout(t); t = setTimeout(draw, 150); });
})();
