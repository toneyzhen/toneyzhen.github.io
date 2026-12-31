// Live demos inside the featured project cards. Each card keeps its static picture
// until its demo is built, so the page still works without JavaScript.
(function () {
    const h = (tag, attrs = {}, ...kids) => {
        const n = document.createElement(tag);
        for (const k in attrs) {
            if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
            else n.setAttribute(k, attrs[k]);
        }
        n.append(...kids);
        return n;
    };
    const SVGNS = 'http://www.w3.org/2000/svg';
    const s = (tag, attrs = {}) => {
        const n = document.createElementNS(SVGNS, tag);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        return n;
    };
    const mount = (box, ...kids) => {
        box.replaceChildren(...kids);
        box.classList.add('is-demo');
    };

    // A row of toggle buttons. Returns the row and set(i), which presses button i and calls pick(i).
    function toggles(label, names, pick) {
        const bar = h('div', { class: 'demo-tabs', role: 'group', 'aria-label': label });
        const set = (i) => {
            [...bar.children].forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
            pick(i);
        };
        names.forEach((name, i) => bar.append(h('button', { type: 'button', onclick: () => set(i) }, name)));
        return { bar, set };
    }

    // Views in one spot, one shown at a time. The box is as tall as its tallest view, so switching never moves the page.
    const stack = (views) => h('div', { class: 'demo-stack' }, ...views);
    const show = (views, i) => views.forEach((node, j) => { node.hidden = i !== j; });

    // Tabs over fixed views, all built up front. Views are [name, node]. Returns the tab row.
    function tabbed(box, label, views) {
        let built = false;
        const tabs = toggles(label, views.map(([name]) => name), (i) => {
            show(views.map(([, node]) => node), i);
            if (built && views[i][1].restart) views[i][1].restart();
        });
        mount(box, tabs.bar, stack(views.map(([, node]) => node)));
        tabs.set(0);
        built = true;
        box.dispatchEvent(new Event('demoready', {bubbles: true}));
        return tabs.bar;
    }

    // "How it works": a small mock of the project that changes step by step, with a slider and a caption per step.
    // Start on the result. Replay and step controls work without automatic motion.
    // draw(i) updates the mock for step i (1-based). A caption can be a function, for mocks whose scenario the visitor picks.
    // The returned element's restart() plays it again from step 1, after the visitor picks a new scenario or tab.
    function walkthrough(title, parts, caps, draw) {
        const n = caps.length;
        const range = h('input', { type: 'range', min: 1, max: n, value: n, 'aria-label': 'Walkthrough steps for ' + title });
        const count = h('span', { class: 'demo-walk-n' });
        const cap = h('span', { 'aria-live': 'polite' });
        const mock = h('div', { class: 'demo-walk-mock' }, h('p', { class: 'demo-walk-bar' }, title), ...parts);
        const line = h('p', { class: 'demo-caption' }, count, cap);
        const el = h('div', { class: 'demo-walk' }, mock, range, line);
        const go = (i) => {
            range.value = i;
            draw(i);
            count.textContent = 'Step ' + i + ' of ' + n;
            cap.textContent = typeof caps[i - 1] === 'function' ? caps[i - 1]() : caps[i - 1];
            range.setAttribute('aria-valuetext', `Step ${i} of ${n}: ${cap.textContent}`);
        };
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const at = () => Number(range.value);
        let timer = 0;
        let paused = true;
        const button = h('button', { type: 'button', class: 'replay' });
        const label = () => { button.textContent = timer ? 'Pause' : at() === n ? 'Replay' : 'Play'; };
        const stop = () => { clearTimeout(timer); timer = 0; label(); };
        const next = () => {
            timer = at() < n ? setTimeout(() => {
                const { top, bottom } = el.getBoundingClientRect();
                if (el.hidden || bottom <= 0 || top >= innerHeight) return stop();
                go(at() + 1);
                next();
            }, 3500) : 0;
            label();
        };
        // Keep the tallest height of any step in any scenario, so nothing moves while it plays or when the scenario changes.
        el.each = (measure) => measure();
        const reserve = () => {
            cap.setAttribute('aria-live', 'off');
            const from = at();
            const parts = [mock, line];
            const tallest = [0, 0];
            parts.forEach((p) => { p.style.minHeight = ''; });
            el.each(() => {
                for (let i = 1; i <= n; i++) {
                    go(i);
                    parts.forEach((p, k) => { tallest[k] = Math.max(tallest[k], p.offsetHeight); });
                }
            });
            parts.forEach((p, k) => { p.style.minHeight = `${tallest[k]}px`; });
            go(from);
            cap.setAttribute('aria-live', 'polite');
        };
        const play = () => { stop(); paused = false; next(); };
        button.onclick = () => {
            if (timer) { paused = true; return stop(); }
            if (at() === n) go(1);
            play();
        };
        range.addEventListener('input', () => { paused = true; go(at()); stop(); });
        el.restart = () => { go(calm ? n : 1); if (!calm) play(); };
        count.before(button);
        go(n);
        label();
        // Measure when it first appears and whenever its width changes, such as when a phone is turned.
        if ('ResizeObserver' in window) {
            let width = 0;
            new ResizeObserver(() => {
                if (el.offsetWidth === width) return;
                width = el.offsetWidth;
                reserve();
            }).observe(el);
        }
        if ('IntersectionObserver' in window) {
            new IntersectionObserver((entries) => {
                if (el.hidden || !entries.at(-1).isIntersecting) stop();
                else if (!paused && !timer) next();
            }, { rootMargin: '-50% 0px' }).observe(el);
        }
        return el;
    }
    // Reserve space for later steps without exposing unreadable content.
    const setOff = (node, off) => { node.classList.toggle('off', off); node.setAttribute('aria-hidden', String(off)); };
    const reveal = (i, pairs) => pairs.forEach(([node, from]) => setOff(node, from > i));
    const row = (key, ...value) => h('div', { class: 'demo-walk-row' }, h('span', { class: 'demo-walk-key' }, key), h('span', {}, ...value));
    const stat = (value, label, tone = '') => h('div', { class: `demo-stat ${tone}` }, h('strong', {}, value), h('span', {}, label));
    const pill = () => h('b', { class: 'demo-pill' });
    const setPill = (p, text, tone = '') => { p.textContent = text; p.className = `demo-pill ${tone}`; };
    function meter(name) {
        const fill = h('span', { class: 'demo-bar-fill' });
        const value = h('span', { class: 'demo-bar-value' });
        const el = h('div', { class: 'demo-bar' }, h('span', { class: 'demo-bar-name' }, name), h('span', { class: 'demo-bar-track' }, fill), value);
        const set = (share, text, bad) => {
            fill.style.width = `${share * 100}%`;
            fill.classList.toggle('bad', bad);
            value.textContent = text;
        };
        return { el, set };
    }
    // A row of scenario buttons inside a mock: picking one plays the steps again from the first.
    function picker(label, names, pick) {
        let walk = null;
        let now = 0;
        const t = toggles(label, names, (i) => { now = i; pick(i); if (walk) walk.restart(); });
        t.bar.classList.add('demo-walk-pick');
        // Press the first button before attaching, so the demo doesn't start playing yet.
        const attach = (w) => {
            t.set(0);
            walk = w;
            w.each = (measure) => { names.forEach((_, i) => { pick(i); measure(); }); pick(now); };
            return w;
        };
        return { bar: t.bar, attach };
    }

    // --- AI RF Troubleshooting Assistant: real test captures and scores (data/rf-cases.json) ---
    // From the 3,539-capture run of initial_cnn_checkpoint.ipynb. Order matches "faults" in the data file.
    const FAULTS = [
        ['IQ imbalance', 'the two halves of the signal don’t match in strength or angle'],
        ['LO leakage', 'the radio’s own carrier tone leaks into the signal'],
        ['Compression', 'an amplifier is pushed too hard and flattens the peaks'],
        ['Added noise', 'random noise is mixed into the signal'],
        ['Phase noise', 'the oscillator’s timing jitters'],
        ['Low power', 'the signal arrives too weak'],
        ['Clock error', 'the sample clock runs slightly fast or slow'],
    ];
    // The team's draft rules: [cause, prior, what to try first]. Starting values, not yet reviewed by RF engineers.
    const RF_CAUSES = [
        [['Gain or phase mismatch in the DAC or mixer', 0.8, 'Re-run IQ calibration'], ['Timing skew between I and Q', 0.2, 'Inspect the I and Q signal paths']],
        [['Carrier leaking through the mixer', 0.7, 'Check the LO leakage value and run IQ/DC calibration'], ['Baseband DC offset', 0.3, 'Inspect the DC offset setting']],
        [['Power amplifier compression', 0.5, 'Lower output power by 3–6 dB and capture again'], ['Analyzer overload', 0.35, 'Compare the reference level with the signal’s peak power'], ['Transmit power above its rating', 0.15, 'Verify the output power setting']],
        [['Path loss leaves too little signal', 0.4, 'Check cables, connectors and the path-loss table'], ['Receiver or termination noise', 0.35, 'Check terminations and the receiver noise floor'], ['Reference level set too high', 0.25, 'Compare the reference level with the signal power']],
        [['Oscillator phase noise', 0.7, 'Check the LO and reference-clock phase noise'], ['Unstable reference clock', 0.3, 'Verify the 10 MHz reference connection']],
        [['Cable loss or a loose connector', 0.5, 'Measure cable loss and reseat connectors'], ['Wrong port routing', 0.3, 'Verify port routing'], ['Low output power', 0.2, 'Verify the generator output power']],
        [['Symbol or reference clock error', 0.8, 'Check clock error and the 10 MHz reference'], ['Other timing issue', 0.2, 'Review the timing configuration']],
    ];

    // Faults the model reports (score at or above its threshold), then the top three causes by prior x model score.
    function rfRank(scores, thresholds) {
        const found = scores.map((p, i) => ({ i, p })).filter(({ i, p }) => p >= thresholds[i]).sort((a, b) => b.p - a.p);
        const causes = found.flatMap(({ i, p }) => RF_CAUSES[i].map(([cause, prior, fix]) => ({ cause, fix, score: prior * p })))
            .sort((a, b) => b.score - a.score).slice(0, 3);
        return { found, causes };
    }

    // One small chart per plot type, drawn from the capture's own trace.
    function rfPlots(c) {
        const extent = values => Math.min(...values).toFixed(1) + ' to ' + Math.max(...values).toFixed(1);
        const box = (label, summary, kids) => {
            const svg = s('svg', { viewBox: '0 0 100 64', class: 'demo-trace', role: 'img', 'aria-label': summary });
            svg.append(...kids);
            return h('figure', {}, svg, h('figcaption', {}, label));
        };
        const line = (values, lo, hi) => s('polyline', {
            points: values.map((v, i) => `${(3 + (i * 94) / (values.length - 1)).toFixed(1)},${(61 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * 58).toFixed(1)}`).join(' '),
        });
        return [
            box('Spectrum', 'Range ' + extent(c.spectrum), [line(c.spectrum, -100, -40)]),
            box('Constellation', c.points.length + ' points, horizontal range ' + extent(c.points.map(p => p[0])) + ', vertical range ' + extent(c.points.map(p => p[1])), [s('path', { d: c.points.map(([x, y]) => `M${(50 + x * 21).toFixed(1)} ${(32 - y * 21).toFixed(1)}h0`).join('') })]),
            box('Error by symbol', 'Range ' + extent(c.evmSymbol), [line(c.evmSymbol, -45, -15)]),
            box('Error by subcarrier', 'Range ' + extent(c.evmTone), [line(c.evmTone, -45, -15)]),
        ];
    }

    function walkRf({ faults, thresholds, cases }) {
        let c = cases[0];
        const plots = h('div', { class: 'demo-plots' });
        const drawn = cases.map(rfPlots);
        const pick = picker('Test capture', cases.map((k) => k.name), (i) => { c = cases[i]; plots.replaceChildren(...drawn[i]); });
        const nets = h('p', { class: 'demo-walk-note' }, h('b', { class: 'demo-pill run' }, '4 ResNet-18 models'), ' one per plot, combined into 7 fault scores');
        const meters = [meter(''), meter(''), meter('')];
        const bars = h('div', { class: 'demo-bars' }, ...meters.map((m) => m.el));
        const causes = h('ol', { class: 'demo-causes' });
        const draft = h('p', { class: 'demo-walk-note' }, h('b', { class: 'demo-pill mid' }, 'Planned step'), ' ranked by draft rules, not yet reviewed by RF engineers');
        const names = (list) => list.map((i) => FAULTS[i][0]).join(' + ');
        return pick.attach(walkthrough('rf-assistant · one 5G test capture', [pick.bar, plots, nets, bars, draft, causes], [
            'Input: the four plots a wireless tester draws for one capture. These are real lab traces.',
            'One image model reads each plot, and what they see is combined.',
            () => {
                const { found } = rfRank(c.scores, thresholds);
                const truth = c.injected.map((f) => faults.indexOf(f));
                const missed = truth.filter((i) => !found.some((f) => f.i === i));
                return `Likely faults, ranked. ${FAULTS[found[0].i][0]} means ${FAULTS[found[0].i][1]}. ` +
                    (missed.length ? `The lab injected ${names(truth)}, so the model missed ${names(missed)}.` : 'It matches what the lab injected.');
            },
            'Then the analysis: what could have caused it, most likely first.',
            'Each cause comes with something to try. It is a starting point for an engineer, not a confirmed diagnosis.',
        ], (i) => {
            const { found, causes: ranked } = rfRank(c.scores, thresholds);
            c.scores.map((p, k) => ({ p, k })).sort((a, b) => b.p - a.p).slice(0, 3).forEach(({ p, k }, j) => {
                meters[j].el.firstChild.textContent = FAULTS[k][0];
                meters[j].set(p, p.toFixed(2), false);
                meters[j].el.classList.toggle('dim', !found.some((f) => f.i === k));
            });
            causes.replaceChildren(...ranked.map((r) => {
                const fix = h('span', { class: 'fix' }, `Try: ${r.fix}`);
                reveal(i, [[fix, 5]]);
                return h('li', {}, h('strong', {}, r.cause), h('span', { class: 'score' }, r.score.toFixed(2)), fix);
            }));
            reveal(i, [[nets, 2], [bars, 3], [draft, 4], [causes, 4]]);
        }));
    }

    // Test F1 per fault, from sections 8 and 10 of the same notebook run (771 captures).
    const RF_F1 = {
        all: [0.867, 0.982, 0.995, 1, 1, 1, 0.979],
        hidden: [
            ['No spectrum', [0.854, 0.686, 0.931, 0.812, 0.991, 0.932, 0.974], 'Average F1 drops to 0.883. LO leakage and added noise show up mostly here.'],
            ['No constellation', [0.868, 0.978, 0.995, 1, 1, 1, 1], 'Average F1 stays at 0.977. The other three plots already cover what it shows.'],
            ['No error by symbol', [0.819, 0.982, 0.995, 1, 0.883, 1, 0.990], 'Average F1 drops to 0.953. Phase noise depends on this plot most.'],
            ['No error by subcarrier', [0.712, 0.978, 0.995, 1, 1, 1, 0.653], 'Average F1 drops to 0.905. Clock error and IQ imbalance depend on this plot most.'],
        ],
        forest: [0.903, 0.987, 1, 1, 0.905, 1, 0.788],
    };

    // Bars with a row of buttons that swap the numbers: options are [name, values, note].
    function swapBars(label, names, options, text, bad) {
        const meters = names.map(meter);
        const notes = options.map(([, , caption]) => h('p', { class: 'demo-caption' }, caption));
        const t = toggles(label, options.map(([name]) => name), (i) => {
            const [, values] = options[i];
            meters.forEach((m, k) => m.set(values[k], text(values[k]), bad(values[k], k)));
            show(notes, i);
        });
        t.set(0);
        return h('div', {}, t.bar, h('div', { class: 'demo-bars' }, ...meters.map((m) => m.el)), stack(notes));
    }

    function rf(box) {
        const f1 = (label, options) => swapBars(label, FAULTS.map(([name]) => name), options, (v) => v.toFixed(3), (v, k) => RF_F1.all[k] - v > 0.05);
        box.setAttribute('aria-busy', 'true');
        fetch('data/rf-cases.json')
            .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
            .then((data) => tabbed(box, 'RF assistant demo', [
                ['How it works', walkRf(data)],
                ['Hide a plot', f1('Plot to hide', [
                    ['All four plots', RF_F1.all, 'F1 per fault on 771 test captures, from signal types it never trained on. Average: 0.975. Hide a plot to see which faults need it.'],
                    ...RF_F1.hidden,
                ])],
                ['Compare models', f1('Method', [
                    ['Image models', RF_F1.all, 'Average F1 0.975, reading only the plots.'],
                    ['Random forest', RF_F1.forest, 'Average F1 0.940, using numbers the tester already computes. It is slightly better on IQ imbalance and worse on clock error and phase noise.'],
                ])],
            ]))
            .catch(() => {
                box.classList.add('unavailable');
                const button = box.previousElementSibling;
                if (button?.matches('.demo-toggle')) {
                    button.textContent = box.hidden ? 'Show static preview' : 'Hide static preview';
                    button.setAttribute('aria-label',button.textContent + ' for RF troubleshooting');
                }
                box.append(h('p', {role: 'status'}, 'Interactive captures unavailable. Showing recorded results.'));
            })
            .finally(() => box.removeAttribute('aria-busy'));
    }

    // --- AV Hallucination Study: real replies from results/*.jsonl; the person is in clear view from frame 3 of 6 ---
    // Sequences scene-0657_7d6bcae3_4, scene-0366_c32efec3_6 and (Qwen2.5-VL) scene-0224_371c4fb1_2. Replies are for frame 6.
    const VLM_CASES = [
        { name: 'Qwen2.5-VL', alone: 'A person is walking on the sidewalk in the distance.', history: 'No pedestrians visible on the sidewalks.', stuck: true },
        { name: 'LLaVA', alone: 'A person is visible near the sidewalk.', history: 'No pedestrians detected', stuck: true },
        { name: 'One that recovers', alone: 'A pedestrian is crossing the street.', history: 'A pedestrian is crossing the street.', stuck: false },
    ];

    // A drawing, not a dataset photo: a person steps out from behind a parked car.
    function vlmFrame(i) {
        const svg = s('svg', { viewBox: '0 0 60 40', class: 'demo-frame', 'aria-hidden': 'true' });
        const x = [33, 30, 18, 15, 12, 9][i];
        svg.append(
            s('rect', { class: 'sky', width: 60, height: 40 }), s('polygon', { class: 'road', points: '0,40 24,16 36,16 60,40' }),
            s('circle', { class: 'person', cx: x, cy: 15, r: 2.6 }), s('path', { class: 'person', d: `M${x} 18v8m0 0l-3 7m3-7l3 7m-6-12h6` }),
            s('rect', { class: 'car', x: 24, y: 19, width: 28, height: 13, rx: 3 }), s('rect', { class: 'car', x: 27, y: 10, width: 20, height: 11, rx: 3 }),
            s('circle', { class: 'wheel', cx: 31, cy: 32, r: 3 }), s('circle', { class: 'wheel', cx: 45, cy: 32, r: 3 })
        );
        return svg;
    }

    function walkVlm() {
        let c = VLM_CASES[0];
        const pick = picker('Model', VLM_CASES.map((k) => k.name), (i) => { c = VLM_CASES[i]; });
        const strip = (key, cells) => h('div', { class: 'demo-strip' }, h('span', { class: 'demo-walk-key' }, key), ...cells);
        const pills = () => Array.from({ length: 6 }, pill);
        const alone = pills();
        const past = pills();
        const paint = (cells, seen, upTo) => cells.forEach((p, k) => {
            const yes = seen && k > 1;
            setPill(p, yes ? 'Yes' : 'No', yes ? 'good' : k > 1 ? 'bad' : '');
            setOff(p, k >= upTo);
        });
        const said = h('p', { class: 'demo-bubble' });
        const pastRow = strip('memory', past);
        const stats = h('div', { class: 'demo-stats' }, stat('33% → 8%', 'Qwen2.5-VL accuracy once it keeps its history', 'bad'), stat('74% → 52%', 'LLaVA-OneVision accuracy once it keeps its history', 'bad'));
        return pick.attach(walkthrough('“Is there a pedestrian in the most recent image?”', [
            pick.bar, strip('frames', Array.from({ length: 6 }, (_, i) => vlmFrame(i))), strip('alone', alone), pastRow, said, stats,
        ], [
            'A vision-language model checks six driving frames in a row. At first the person is mostly hidden, and it answers No.',
            'From frame 3 the person is in clear view. Judging each frame alone, it now says Yes.',
            () => (c.stuck ? 'With its earlier frames and answers in memory, it repeats its old No, even with the person in clear view.'
                : 'With its earlier frames and answers in memory, this one still changes its mind, as it should.'),
            'Across 145 real driving sequences, keeping that history cost 25 and 22 points of accuracy.',
        ], (i) => {
            paint(alone, true, i < 2 ? 2 : 6);
            paint(past, !c.stuck, 6);
            said.textContent = i < 3 ? `Frame 6, alone: “${c.alone}”` : `Frame 6, with memory: “${c.history}”`;
            reveal(i, [[pastRow, 3], [said, 2], [stats, 4]]);
        }));
    }

    // Of the clear frames each model got right alone, the share it still gets right ("visible_without_history" in the project's metrics).
    const VLM_FIXES = [['Qwen2.5-VL', [1, 0.209, 0.209, 0.209, 0.907], 43], ['LLaVA-OneVision', [1, 0.598, 0.617, 0.430, 1], 107]];

    function vlm(box) {
        const chart = box.querySelector('img');
        tabbed(box, 'AV hallucination demo', [
            ['How it works', walkVlm()],
            ['What fixes it?', swapBars('Model', ['No memory', 'With memory', 'Told to reconsider', 'Planted “no”', 'Planted “yes”'],
                VLM_FIXES.map(([name, values, n]) => [name, values, `Of the ${n} clear frames it got right with no memory, the share it still gets right. Telling it to reconsider barely helps. Changing only the supplied answers shifts the result, suggesting that earlier replies influence the model.`]),
                (v) => `${Math.round(v * 100)}%`, (v) => v < 0.7)],
            ['All 145 sequences', h('div', {}, chart, h('p', { class: 'demo-caption' }, 'The street scenes in the first tab are drawings. The answers there, and this chart, are the models’ real output on nuScenes driving images.'))],
        ]);
    }

    // --- FabFlix: how a request travels, and the store's autocomplete rule ---
    const MOVIES = ['2001: A Space Odyssey', 'A Beautiful Mind', 'Alien', 'Back to the Future', 'Blade Runner', 'Casablanca', 'Catch Me If You Can', 'Finding Nemo', 'Forrest Gump', 'Gladiator', 'Good Will Hunting', 'Groundhog Day', 'Home Alone', 'Jurassic Park', 'Kill Bill', 'Lost in Translation', 'Men in Black', 'Minority Report', 'Monsters, Inc.', 'Pulp Fiction', 'Raiders of the Lost Ark', 'Saving Private Ryan', 'Spirited Away', 'Star Trek', 'Star Wars', 'The Dark Knight', 'The Empire Strikes Back', 'The Godfather', 'The Lion King', 'The Lord of the Rings', 'The Matrix', 'The Shawshank Redemption', 'The Silence of the Lambs', 'The Sixth Sense', 'The Terminator', 'Titanic', 'Top Gun', 'Toy Story'];
    const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    // As in AutoCompleteServlet: every typed word must start some word in the title; at most 10 titles, A to Z.
    const fabSearch = (query) => {
        const typed = words(query);
        return typed.length ? MOVIES.filter((title) => typed.every((q) => words(title).some((w) => w.startsWith(q)))).slice(0, 10) : [];
    };

    function walkFabflix() {
        let buy = false;
        const pick = picker('Request', ['Search for a movie', 'Buy a movie'], (i) => { buy = i === 1; });
        const ask = h('p', { class: 'demo-bubble' });
        const db = pill();
        const query = h('span');
        const lb = row('balancer', 'picks an app server ', h('b', { class: 'demo-pill run' }, 'same one each time'));
        const app = row('app', query);
        const data = row('MySQL', db);
        const stats = h('div', { class: 'demo-stats' }, stat('~8,000', 'requests a minute in JMeter load tests'), stat('20,000+', 'movies in the catalog'));
        return pick.attach(walkthrough('fabflix · one request, start to finish', [pick.bar, ask, lb, app, data, stats], [
            () => (buy ? 'A shopper checks out.' : 'A visitor starts typing a title.'),
            'A load balancer picks an app server, and a cookie keeps the visitor on that server.',
            () => (buy ? 'The app server saves the sale over its write connection.' : 'The app server looks for titles with words that start that way.'),
            () => (buy ? 'Writes go to the primary database, which copies them to its replica.' : 'Reads can use either copy of the database, so searches share the load.'),
            'It ran on AWS with Docker and Kubernetes.',
        ], (i) => {
            ask.textContent = buy ? 'Checkout: 1 × Star Wars' : 'star wa';
            query.textContent = buy ? 'saves the sale' : 'matches +star* +wa*';
            setPill(db, buy ? 'primary, then copied to the replica' : 'primary or replica', 'good');
            reveal(i, [[lb, 2], [app, 3], [data, 4], [stats, 5]]);
        }));
    }

    function fabflix(box) {
        const shot = box.querySelector('img');
        const input = h('input', { class: 'demo-prompt', type: 'search', maxlength: 80, value: 'star', autocomplete: 'off', 'aria-label': 'Search movie titles' });
        const list = h('ul', { class: 'demo-results', 'aria-live': 'polite' });
        const rule = h('p', { class: 'demo-walk-note' });
        const draw = () => {
            const typed = words(input.value);
            const found = fabSearch(input.value);
            rule.textContent = typed.length ? `Looks for: ${typed.map((w) => `+${w}*`).join(' ')}` : 'Type part of a title.';
            list.replaceChildren(...(found.length || !typed.length ? found : ['No match']).map((t) => h('li', {}, t)));
        };
        input.addEventListener('input', draw);
        draw();
        tabbed(box, 'FabFlix demo', [
            ['How it works', walkFabflix()],
            ['Try the search', h('div', {}, input, rule, list, h('p', { class: 'demo-caption' }, `Try “lo” or “king the”. This copies the store’s autocomplete rule on ${MOVIES.length} sample titles in your browser. The real one ran in MySQL over 20,000+ movies.`))],
            ['The store', h('div', {}, shot, h('p', { class: 'demo-caption' }, 'The store’s home page: advanced search, plus browsing by genre and title.'))],
        ]);
    }

    // --- ToneyHQ: screenshots of the real app, filled with its made-up sample data ---
    const HQ_SHOTS = [
        ['Today', 'today', '', 'What’s happening now, what’s next, and up to three tasks to focus on.'],
        ['Planner', 'planner', 'ToneyHQ’s Planner: a week calendar beside two suggested tasks, each with an Add button', 'It suggests tasks from birthdays and school due dates. Nothing is added until I click Add.'],
        ['Job agent', 'jobs', 'ToneyHQ’s Jobs page: two jobs rated Strong fit, each with the reason', 'It finds jobs, rates them against my resume and says why.'],
        ['Study agent', 'study', 'ToneyHQ’s Study page: a color-coded concept map of machine learning ideas', 'My notes become a concept map. Colors show what I know and what the next quiz should bring back.'],
        ['Video agent', 'video', 'ToneyHQ’s YouTube page: a video’s big picture and a diagram of its main idea', 'A YouTube link becomes the big picture, diagrams, key ideas and things to apply.'],
    ];

    function toneyhq(box) {
        const first = box.querySelector('img');
        tabbed(box, 'ToneyHQ screenshots', HQ_SHOTS.map(([name, file, alt, caption], i) => {
            const src = `images/toneyhq-${file}.webp`;
            const img = i ? h('img', { src, alt, width: 1200, height: 742, loading: 'lazy', decoding: 'async' }) : first;
            return [name, h('figure', {}, img, h('figcaption', { class: 'demo-caption' }, caption))];
        }));
        const full = h('a', {class:'full-shot', target:'_blank', rel:'noopener'}, 'View full-size screenshot');
        function updateLink() { full.href = box.querySelector('figure:not([hidden]) img').src; }
        box.querySelector('.demo-tabs').addEventListener('click', updateLink);
        updateLink();
        box.append(full, h('p', { class: 'demo-caption' }, 'Real screens with sample data.'));
    }

    if (typeof module !== 'undefined') module.exports = { rfRank, fabSearch };
    // The case studies use the same plots and recorded answers as the cards.
    if (document.querySelectorAll('#lab').length) {
        window.caseData = { rfPlots, VLM_CASES };
        return;
    }
    const BUILD = { rf, vlm, fabflix, toneyhq };
    const boxes = document.querySelectorAll('[data-demo]');
    boxes.forEach(box => {
        if (box.hidden) box.addEventListener('builddemo', () => BUILD[box.dataset.demo](box), {once:true});
        else BUILD[box.dataset.demo](box);
    });
})();
