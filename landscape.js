// Keep the SVG sky until a frame has actually rendered. No external WebGL runtime.
(() => {
    const scene = document.querySelector('.summit');
    const world = scene.querySelector('.landscape');
    const canvas = document.getElementById('curtains');
    const root = document.documentElement;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    const constrained = navigator.connection?.saveData || navigator.deviceMemory <= 2;
    let visible = false, frame = 0, meteor, sunset, draw, last = 0, elapsed = 0;
    let cursor = .6, target = .6;

    // A strip of light is sampled at three depths. Closely spaced rays follow
    // the same winding lower edge, with a broader, softer band above it.
    function renderer() {
        const gl = canvas.getContext('webgl', {
            alpha: true, antialias: false, depth: false, powerPreference: 'low-power'
        });
        if (!gl) return null;
        const program = gl.createProgram();
        function attach(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `
            attribute vec2 pos;
            varying vec2 uv;
            void main() {
                uv = pos * .5 + .5;
                gl_Position = vec4(pos, 0., 1.);
            }`);
        attach(gl.FRAGMENT_SHADER, `
            precision mediump float;
            varying vec2 uv;
            uniform float time, pointer;
            float hash(float x) { return fract(sin(mod(x, 256.) * 7.31) * 123.41); }
            float noise(float x) {
                float i = floor(x);
                return mix(hash(i), hash(i+1.), smoothstep(0.,1.,fract(x)));
            }
            void main() {
                vec3 color = vec3(0.);
                float t = time * .19;
                for (int i = 0; i < 3; i++) {
                    float layer = float(i);
                    float x = uv.x + .07 * uv.y + .06 * layer + .035 * (pointer - .5);
                    float curve = .27 + .46*x + .089*sin(9.*x+t+layer)
                        + .045*sin(19.*x-t*.67+layer) + .08*layer;
                    float y = uv.y - curve;
                    float coord = x + .032*t + .012*sin(17.*x+t);
                    float ray = .32 + .42*noise(coord*53.) + .26*noise(coord*171.);
                    float glow = exp(-abs(y)*10.);
                    float sheet = smoothstep(-.035,.012,y)*exp(-max(y,0.)*5.6);
                    vec3 tint = mix(vec3(.16,.72,.52),vec3(.18,.45,.86),smoothstep(.0,.27,y+.055*layer));
                    tint = mix(tint, vec3(.54,.33,.92), smoothstep(.65,1.04,x+.10*sin(t))*.60);
                    color += tint * (sheet*ray*.67 + glow*.21) / (1.+layer*.72);
                }
                color *= .78 + .25*cos(6.*(uv.x-pointer));
                gl_FragColor = vec4(color, max(color.g,max(color.r,color.b))*.78);
            }`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
        const pos = gl.getAttribLocation(program, 'pos');
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
        const time = gl.getUniformLocation(program, 'time');
        const pointer = gl.getUniformLocation(program, 'pointer');
        canvas.width = Math.min(720, Math.round(world.clientWidth * .8));
        canvas.height = Math.round(canvas.width * .55);
        gl.viewport(0, 0, canvas.width, canvas.height);
        return () => {
            gl.uniform1f(time, elapsed);
            gl.uniform1f(pointer, cursor);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
    }

    function tick(now) {
        if (now - last >= 1000 / (fine.matches ? 24 : 15)) {
            elapsed += Math.min(.1, (now - last) / 1000);
            last = now;
            cursor += (target - cursor) * .08;
            draw();
        }
        frame = requestAnimationFrame(tick);
    }
    function scheduleStar() {
        meteor = setTimeout(() => {
            if (!world.classList.contains('wish')) document.getElementById('moon').onclick(); // not click(): that would also close an open menu
            scheduleStar();
        }, 24000 + Math.random() * 32000);
    }
    function resetDepth() {
        world.style.removeProperty('--dx');
        world.style.removeProperty('--dy');
        target = .6;
    }
    function sync() {
        cancelAnimationFrame(frame);
        clearTimeout(meteor);
        if (!fine.matches) { resetDepth(); scene.classList.remove('gpu-lights'); }
        if (still.matches || constrained) {
            resetDepth();
            scene.classList.remove('gpu-lights', 'changing-sky');
            return;
        }
        if (!visible || document.hidden || root.classList.contains('day')) return;
        scheduleStar();
        if (!fine.matches) return; // Touch screens retain the animated CSS aurora.
        if (draw === undefined) draw = renderer();
        if (!draw) return;
        draw();
        scene.classList.add('gpu-lights');
        frame = requestAnimationFrame(tick);
    }
    canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        draw = null;
        cancelAnimationFrame(frame);
        scene.classList.remove('gpu-lights');
    });
    canvas.addEventListener('webglcontextrestored', () => { draw = undefined; sync(); });
    new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        scene.classList.toggle('resting', !visible);
        sync();
    }).observe(scene);
    document.addEventListener('visibilitychange', sync);
    fine.addEventListener('change', sync);
    still.addEventListener('change', sync);
    new MutationObserver(() => {
        if (visible && !still.matches && !constrained) {
            clearTimeout(sunset);
            scene.classList.remove('changing-sky');
            void scene.offsetWidth;
            scene.classList.add('changing-sky');
            sunset = setTimeout(() => scene.classList.remove('changing-sky'), 2150);
        }
        sync();
    }).observe(root, { attributes: true, attributeFilter: ['class'] });

    const intro = document.querySelector('.intro');
    intro.addEventListener('pointermove', e => {
        if (!fine.matches || still.matches || constrained || e.pointerType !== 'mouse') return;
        const rect = intro.getBoundingClientRect();
        target = (e.clientX - rect.left) / rect.width;
        world.style.setProperty('--dx', (target - .5) * 8 + 'px');
        world.style.setProperty('--dy', ((e.clientY - rect.top) / rect.height - .5) * 5 + 'px');
    });
    intro.addEventListener('pointerleave', resetDepth);
})();
