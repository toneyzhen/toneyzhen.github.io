// Interactive companions to the three case studies.
(() => {
    const lab = document.getElementById('lab');
    if (window === window.top) {
        document.querySelector('.case-link')?.addEventListener('click', e => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            try { sessionStorage.setItem('returnDemo', e.currentTarget.hash); } catch {}
        });
    }
    const $ = selector => lab.querySelector(selector);
    const button = (text, fn) => {
        const b = document.createElement('button');
        b.textContent = text;
        b.onclick = fn;
        return b;
    };

    async function radio() {
        const response = await fetch('data/rf-cases.json');
        if (!response.ok) throw Error('Capture data unavailable');
        const { cases, thresholds, faults } = await response.json();
        lab.innerHTML = `
            <small>Recorded model outputs · Five test captures</small>
            <h2>Which faults would you flag?</h2>
            <p>Pick a capture to see its four plots. Change the decision threshold to see how the calls change. The ResNet scores are recorded, so the model doesn’t need to run again.</p>
            <div class="choices"></div>
            <div class="plots"></div>
            <div class="controls">
                <label>Shared threshold <output></output>
                    <input type="range" min="0.001" max="1" step="0.001" value="0.5">
                </label>
                <button id="reset">Use original thresholds</button>
            </div>
            <div class="scores"></div>
            <p role="status"></p>`;
        let current, original = true;
        const range = $('input');
        const pretty = key => key.replaceAll('_', ' ').replace('iq ', 'IQ ').replace('lo ', 'LO ');
        function update() {
            const calls = [];
            $('output').textContent = original ? 'Off · per-fault cutoffs' : Number(range.value).toFixed(3);
            $('.scores').replaceChildren(...current.scores.map((score, i) => {
                const cutoff = original ? thresholds[i] : Number(range.value);
                const yes = score >= cutoff;
                const actual = current.injected.includes(faults[i]);
                const row = document.createElement('div');
                if (yes) calls.push(faults[i]);
                row.innerHTML = `<span>${pretty(faults[i])}</span><span class="meter"><i style="width:${100*score}%"></i><b style="left:${cutoff*100}%"></b></span><span>${score.toFixed(3)}</span><strong>${yes ? actual ? 'Hit' : 'False alarm' : actual ? 'Miss' : 'Clear'}</strong>`;
                row.title = 'Cutoff ' + cutoff;
                const detail = document.createElement('span');
                detail.className = 'sr-only';
                detail.textContent = 'Cutoff ' + cutoff;
                row.append(detail);
                if (yes !== actual) row.classList.add('mismatch');
                return row;
            }));
            $('[role=status]').textContent = 'Injected: ' + current.injected.map(pretty).join(', ') +
                '. Flagged: ' + (calls.map(pretty).join(', ') || 'none') + '. The white markers show the cutoffs.';
        }
        function select(c) {
            current = c;
            $('.plots').replaceChildren(...window.caseData.rfPlots(c));
            [...$('.choices').children].forEach((b, i) => b.setAttribute('aria-pressed', cases[i] === c));
            update();
        }
        for (const c of cases) $('.choices').append(button(c.name, () => select(c)));
        range.oninput = () => { original = false; update(); };
        $('#reset').onclick = () => { original = true; range.value = .5; update(); };
        select(cases[0]);
    }

    function driving() {
        lab.innerHTML = `
            <small>Six-frame challenge</small><h2>Can you see a pedestrian?</h2>
            <p>Make a call on each illustrated frame, then compare your last answer with recorded model replies from the study. The drawings illustrate the task and aren’t the original camera images.</p>
            <div class="drive">
                <svg viewBox="0 0 480 236" role="img" aria-label="Illustrated road beside a parked car">
                    <rect width="480" height="236" fill="#6a8e9c"/>
                    <circle cx="365" cy="39" r="21" fill="#ffe7ac"/>
                    <path fill="#2e5b6e" d="M0 110V26H65V69H92V48H152V85H191V64H246V100H316V82H410V53H480V110Z"/>
                    <path stroke="#a9c3cd" stroke-width="12" stroke-dasharray="8 6" d="M10 44H58M105 62H146M430 70H474"/>
                    <path fill="#9eafb6" d="M0 107H480V236H0Z"/>
                    <path fill="#214250" d="M192 107H272L480 236H0Z"/>
                    <path stroke="#edda9e" stroke-width="4" stroke-dasharray="14 11" d="M230 112L202 236"/>
                    <g id="walker"><circle r="8" cy="-9" fill="#ffc986"/>
                        <path d="M0 25L-10 48M1 25L10 48" stroke="#153441" stroke-width="7" stroke-linecap="round"/>
                        <path d="M-8 27L-6 1H6L10 27Z" fill="#ffbc37"/><path stroke="#ffbc37" stroke-width="5" d="M-4 5L-14 22M5 5L14 19"/></g>
                    <g fill="#122f3c"><rect x="265" y="179" width="32" height="29" rx="6"/><rect x="403" y="179" width="32" height="29" rx="6"/></g>
                    <path fill="#276984" stroke="#95b7c5" stroke-width="2" d="M253 187V131L282 75H414L446 131V187Z"/>
                    <path fill="#103545" d="M268 126L289 83H407L432 126Z"/>
                    <path stroke="#fa6457" stroke-width="13" d="M263 146H300M398 146H436"/>
                    <rect x="326" y="156" width="48" height="17" fill="#dae2e5"/>
                </svg>
                <div><strong id="progress" aria-live="polite"></strong><div class="choices"></div></div>
            </div><div id="reveal" aria-live="polite"></div>`;
        const answers = [];
        const reveal = $('#reveal');
        function frame() {
            const i = answers.length;
            $('#walker').setAttribute('transform', 'translate(' + [340,308,231,198,167,135][i] + ' 107)');
            $('#progress').textContent = 'Frame ' + (i+1) + ' of 6';
            $('.choices').replaceChildren(...['Yes','No','Unsure'].map(label => button(label, () => {
                answers.push(label);
                if (answers.length < 6) frame();
                else finish();
                $('.choices button').focus({preventScroll:true});
            })));
        }
        function finish() {
            $('#progress').textContent = 'Your calls: ' + answers.join(' · ');
            $('.choices').replaceChildren(button('Play again', () => {
                answers.length = 0;
                reveal.replaceChildren();
                frame();
                $('.choices button').focus({preventScroll:true});
            }));
            reveal.innerHTML = '<p><strong>Final frame: ' + answers[5] + '.</strong> The pedestrian is visible. Compare two separate examples from the study below.</p>';
            for (const c of window.caseData.VLM_CASES.slice(0, 2)) {
                const row = document.createElement('div');
                row.className = 'comparison';
                row.innerHTML = `<strong>${c.name}</strong><span>Alone<br>“${c.alone}”</span><span>With history<br>“${c.history}”</span>`;
                reveal.append(row);
            }
        }
        frame();
    }

    function traffic() {
        lab.innerHTML = `
            <small>Illustrative simulation · Not benchmark data</small>
            <h2>What happens when a server goes offline?</h2>
            <p>Each simulated server can process 60 requests per second. With pooling, the database can serve 100 per second. Without it, this example assumes 55.</p>
            <div class="controls">
                <label>Incoming traffic <output></output><input type="range" min="10" max="180" value="90" step="5"></label>
                <label><input id="backup" type="checkbox" checked> Server B online</label>
                <label><input id="pool" type="checkbox" checked> Pool connections</label>
            </div>
            <div class="network">
                <span>Requests routed in one second</span><i></i><div><span id="a"></span><span id="b"></span></div><i></i><span id="db"></span>
            </div>
            <p role="status"></p>`;
        function recalc() {
            const rate = Number($('input').value);
            const online = $('#backup').checked;
            const database = $('#pool').checked ? 100 : 55;
            const servers = online ? 120 : 60;
            const served = Math.min(rate, database, servers);
            $('output').textContent = rate + ' req/s';
            // One round-robin interval starting at A. Routed demand can exceed throughput.
            $('#a').textContent = 'A · ' + (online ? Math.ceil(rate / 2) : rate) + ' routed';
            $('#b').textContent = online ? 'B · ' + Math.floor(rate / 2) + ' routed' : 'B · offline';
            $('#b').classList.toggle('offline', !online);
            $('#db').textContent = 'MySQL · ' + served + ' req/s';
            $('.network').style.setProperty('--speed', 1.6 - rate / 160 + 's');
            $('[role=status]').textContent = served === rate ? 'All requests served within the assumed capacity.' :
                (rate-served) + ' requests per second exceed capacity. Bottleneck: ' + (servers < database ? 'application servers.' : 'database.');
        }
        lab.oninput = recalc;
        recalc();
    }

    const build = { rf: radio, vlm: driving, fabflix: traffic }[lab.dataset.case];
    lab.hidden = false;
    Promise.resolve().then(build).catch(() => {
        lab.textContent = 'The interactive example could not load. The full project results are below.';
    });
    if (location.hash === '#lab') lab.scrollIntoView({behavior:'instant'});
})();
