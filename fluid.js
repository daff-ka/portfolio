/* Dym za kursorem — lekka symulacja płynu w WebGL2.
   Klasyczne "stable fluids": adwekcja, wirowość, ciśnienie (Jacobi), odjęcie gradientu.
   Kursor wdmuchuje w płyn prędkość i odrobinę szarego "dymu", który się kłębi i rozpływa.
   Bez WebGL2 / na ekranach dotykowych / przy prefers-reduced-motion efektu po prostu nie ma. */

const SETTINGS = {
    simRes: 128,            // rozdzielczość siatki prędkości (niższa = lżej, bardziej miękko)
    dyeRes: 512,            // rozdzielczość "dymu"
    densityDissipation: 2.2,  // jak szybko dym gaśnie (na sekundę)
    velocityDissipation: 0.35,
    pressure: 0.8,
    pressureIterations: 20,
    curl: 18,               // kłębienie się dymu
    splatRadius: 0.0014,    // wielkość "dmuchnięcia" (ułamek ekranu)
    splatForce: 3200,
    puffStrength: 9,        // obłok po najechaniu na link: ile razy mocniejszy niż ślad kursora
    color: [0.018, 0.018, 0.018], // ciemnoszary dym; im wyżej, tym jaśniej
};

export function setupSmoke(host) {
    const noop = { puff() {} };
    if (!window.matchMedia('(pointer: fine)').matches) return noop;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return noop;

    const canvas = document.createElement('canvas');
    canvas.className = 'hero__trail';
    canvas.setAttribute('aria-hidden', 'true');
    host.append(canvas);

    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, stencil: false });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { canvas.remove(); return noop; }
    gl.getExtension('OES_texture_float_linear');

    /* ---------- shadery ---------- */

    const vert = `#version 300 es
    precision highp float;
    in vec2 aPos;
    uniform vec2 texel;
    out vec2 vUv, vL, vR, vT, vB;
    void main () {
        vUv = aPos * 0.5 + 0.5;
        vL = vUv - vec2(texel.x, 0.0); vR = vUv + vec2(texel.x, 0.0);
        vT = vUv + vec2(0.0, texel.y); vB = vUv - vec2(0.0, texel.y);
        gl_Position = vec4(aPos, 0.0, 1.0);
    }`;

    const frag = (body) => `#version 300 es
    precision highp float;
    precision highp sampler2D;
    in vec2 vUv, vL, vR, vT, vB;
    out vec4 o;
    ${body}`;

    const shaders = {
        splat: frag(`
            uniform sampler2D target; uniform float aspect; uniform vec3 color; uniform vec2 point; uniform float radius;
            void main () {
                vec2 p = vUv - point; p.x *= aspect;
                o = vec4(texture(target, vUv).xyz + exp(-dot(p, p) / radius) * color, 1.0);
            }`),
        advect: frag(`
            uniform sampler2D velocity, source; uniform vec2 texel; uniform float dt, dissipation;
            void main () {
                vec2 coord = vUv - dt * texture(velocity, vUv).xy * texel;
                o = texture(source, coord) / (1.0 + dissipation * dt);
            }`),
        divergence: frag(`
            uniform sampler2D velocity;
            void main () {
                float L = texture(velocity, vL).x, R = texture(velocity, vR).x;
                float T = texture(velocity, vT).y, B = texture(velocity, vB).y;
                o = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
            }`),
        curl: frag(`
            uniform sampler2D velocity;
            void main () {
                float L = texture(velocity, vL).y, R = texture(velocity, vR).y;
                float T = texture(velocity, vT).x, B = texture(velocity, vB).x;
                o = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
            }`),
        vorticity: frag(`
            uniform sampler2D velocity, curl; uniform float strength, dt;
            void main () {
                float L = texture(curl, vL).x, R = texture(curl, vR).x;
                float T = texture(curl, vT).x, B = texture(curl, vB).x, C = texture(curl, vUv).x;
                vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
                f /= length(f) + 0.0001; f *= strength * C; f.y *= -1.0;
                o = vec4(texture(velocity, vUv).xy + f * dt, 0.0, 1.0);
            }`),
        pressure: frag(`
            uniform sampler2D pressure, divergence;
            void main () {
                float L = texture(pressure, vL).x, R = texture(pressure, vR).x;
                float T = texture(pressure, vT).x, B = texture(pressure, vB).x;
                o = vec4((L + R + B + T - texture(divergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
            }`),
        gradient: frag(`
            uniform sampler2D pressure, velocity;
            void main () {
                float L = texture(pressure, vL).x, R = texture(pressure, vR).x;
                float T = texture(pressure, vT).x, B = texture(pressure, vB).x;
                o = vec4(texture(velocity, vUv).xy - vec2(R - L, T - B), 0.0, 1.0);
            }`),
        scale: frag(`
            uniform sampler2D tex; uniform float value;
            void main () { o = value * texture(tex, vUv); }`),
        display: frag(`
            uniform sampler2D tex;
            void main () {
                vec3 c = texture(tex, vUv).rgb;
                float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
                o = vec4(c / max(a, 0.0001), a);
            }`),
    };

    const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
    };
    const vs = compile(gl.VERTEX_SHADER, vert);
    const programs = {};
    for (const [name, src] of Object.entries(shaders)) {
        const p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, compile(gl.FRAGMENT_SHADER, src));
        gl.bindAttribLocation(p, 0, 'aPos');
        gl.linkProgram(p);
        const u = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
            const info = gl.getActiveUniform(p, i);
            u[info.name] = gl.getUniformLocation(p, info.name);
        }
        programs[name] = { p, u };
    }

    // pełnoekranowy prostokąt
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    /* ---------- bufory (ping-pong) ---------- */

    const fbo = (w, h, internal, format) => {
        gl.activeTexture(gl.TEXTURE0);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.HALF_FLOAT, null);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return { tex, fb, w, h, texel: [1 / w, 1 / h],
            attach(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; } };
    };
    const double = (w, h, internal, format) => {
        let a = fbo(w, h, internal, format), b = fbo(w, h, internal, format);
        return { get read() { return a; }, get write() { return b; }, swap() { [a, b] = [b, a]; }, w, h, texel: a.texel };
    };

    const res = (r) => {
        const aspect = canvas.width / canvas.height;
        return aspect > 1 ? [Math.round(r * aspect), r] : [r, Math.round(r / aspect)];
    };

    let velocity, dye, divergence, curl, pressure;
    const initBuffers = () => {
        const [sw, sh] = res(SETTINGS.simRes);
        const [dw, dh] = res(SETTINGS.dyeRes);
        velocity = double(sw, sh, gl.RG16F, gl.RG);
        dye = double(dw, dh, gl.RGBA16F, gl.RGBA);
        divergence = fbo(sw, sh, gl.R16F, gl.RED);
        curl = fbo(sw, sh, gl.R16F, gl.RED);
        pressure = double(sw, sh, gl.R16F, gl.RED);
    };

    const resize = () => {
        canvas.width = host.clientWidth;
        canvas.height = host.clientHeight;
        initBuffers();
    };
    resize();
    window.addEventListener('resize', resize);

    const blit = (target) => {
        if (target) { gl.viewport(0, 0, target.w, target.h); gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); }
        else { gl.viewport(0, 0, canvas.width, canvas.height); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    };
    const use = (name, texel) => {
        const pr = programs[name];
        gl.useProgram(pr.p);
        if (pr.u.texel && texel) gl.uniform2f(pr.u.texel, texel[0], texel[1]);
        return pr.u;
    };

    /* ---------- wejście z kursora ---------- */

    const pointer = { x: 0, y: 0, dx: 0, dy: 0, moved: false, ready: false };
    host.addEventListener('pointermove', (e) => {
        const r = host.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = 1 - (e.clientY - r.top) / r.height;
        if (pointer.ready) {
            pointer.dx = (x - pointer.x) * (r.width / r.height > 1 ? r.width / r.height : 1);
            pointer.dy = (y - pointer.y) * (r.width / r.height < 1 ? r.height / r.width : 1);
            pointer.moved = Math.abs(pointer.dx) + Math.abs(pointer.dy) > 0;
        }
        pointer.x = x; pointer.y = y; pointer.ready = true;
    });

    // obłoki zlecone z zewnątrz (np. najechanie na link) — wykonywane w pętli
    const puffs = [];

    const splat = (x, y, dx, dy, strength = 1, size = 1) => {
        const aspect = canvas.width / canvas.height;
        let u = use('splat', velocity.texel);
        gl.uniform1i(u.target, velocity.read.attach(0));
        gl.uniform1f(u.aspect, aspect);
        gl.uniform2f(u.point, x, y);
        gl.uniform3f(u.color, dx, dy, 0);
        gl.uniform1f(u.radius, SETTINGS.splatRadius * size * (aspect > 1 ? aspect : 1));
        blit(velocity.write); velocity.swap();

        u = use('splat', dye.texel);
        gl.uniform1i(u.target, dye.read.attach(0));
        gl.uniform3f(u.color, ...SETTINGS.color.map((c) => c * strength));
        blit(dye.write); dye.swap();
    };

    /* ---------- krok symulacji ---------- */

    const step = (dt) => {
        let u = use('curl', velocity.texel);
        gl.uniform1i(u.velocity, velocity.read.attach(0));
        blit(curl);

        u = use('vorticity', velocity.texel);
        gl.uniform1i(u.velocity, velocity.read.attach(0));
        gl.uniform1i(u.curl, curl.attach(1));
        gl.uniform1f(u.strength, SETTINGS.curl);
        gl.uniform1f(u.dt, dt);
        blit(velocity.write); velocity.swap();

        u = use('divergence', velocity.texel);
        gl.uniform1i(u.velocity, velocity.read.attach(0));
        blit(divergence);

        u = use('scale', velocity.texel);
        gl.uniform1i(u.tex, pressure.read.attach(0));
        gl.uniform1f(u.value, SETTINGS.pressure);
        blit(pressure.write); pressure.swap();

        u = use('pressure', velocity.texel);
        gl.uniform1i(u.divergence, divergence.attach(0));
        for (let i = 0; i < SETTINGS.pressureIterations; i++) {
            gl.uniform1i(u.pressure, pressure.read.attach(1));
            blit(pressure.write); pressure.swap();
        }

        u = use('gradient', velocity.texel);
        gl.uniform1i(u.pressure, pressure.read.attach(0));
        gl.uniform1i(u.velocity, velocity.read.attach(1));
        blit(velocity.write); velocity.swap();

        u = use('advect', velocity.texel);
        gl.uniform1i(u.velocity, velocity.read.attach(0));
        gl.uniform1i(u.source, velocity.read.attach(0));
        gl.uniform1f(u.dt, dt);
        gl.uniform1f(u.dissipation, SETTINGS.velocityDissipation);
        blit(velocity.write); velocity.swap();

        u = use('advect', velocity.texel);
        gl.uniform1i(u.velocity, velocity.read.attach(0));
        gl.uniform1i(u.source, dye.read.attach(1));
        gl.uniform1f(u.dissipation, SETTINGS.densityDissipation);
        blit(dye.write); dye.swap();
    };

    let last = performance.now();
    let running = true;
    new IntersectionObserver(([e]) => { running = e.isIntersecting; if (running) { last = performance.now(); requestAnimationFrame(frame); } }).observe(host);

    function frame(now) {
        if (!running) return;
        const dt = Math.min((now - last) / 1000, 0.0166);
        last = now;
        while (puffs.length) {
            const f = puffs.shift();
            // kilka drobnych dmuchnięć w górę z lekkim rozrzutem = kłębiący się obłok
            for (let k = 0; k < 6; k++) {
                const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
                const v = 0.02 + Math.random() * 0.015;
                splat(f.x + (Math.random() - 0.5) * 0.02, f.y, Math.cos(a) * v * SETTINGS.splatForce, -Math.sin(a) * v * SETTINGS.splatForce,
                    SETTINGS.puffStrength, 2.2);
            }
        }
        if (pointer.moved) {
            splat(pointer.x, pointer.y, pointer.dx * SETTINGS.splatForce, pointer.dy * SETTINGS.splatForce);
            pointer.moved = false;
        }
        step(dt);
        const u = use('display', null);
        gl.uniform1i(u.tex, dye.read.attach(0));
        blit(null);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    return {
        // obłok dymu w punkcie ekranu (clientX, clientY)
        puff(clientX, clientY) {
            const r = host.getBoundingClientRect();
            puffs.push({ x: (clientX - r.left) / r.width, y: 1 - (clientY - r.top) / r.height });
        },
    };
}
