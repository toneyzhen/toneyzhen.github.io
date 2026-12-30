// Restore the visitor's sky before the first paint.
(() => {
    const root = document.documentElement;
    try { root.classList.toggle('day', localStorage.getItem('tz-sky') === 'day'); } catch {}

    document.addEventListener('DOMContentLoaded', () => {
        const byId = id => document.getElementById(id);
        const sky = document.querySelector('.sky-switch');
        const skyLabel = () => root.classList.contains('day') ? 'Switch to polar night' : 'Switch to daylight';
        function updateSky() {
            sky.title = skyLabel();
            sky.setAttribute('aria-label', sky.title);
        }
        sky.hidden = false;
        updateSky();
        sky.onclick = () => {
            const day = root.classList.toggle('day');
            try { localStorage.setItem('tz-sky', day ? 'day' : 'night'); } catch {}
            updateSky();
        };
        if (!byId('explorer')) return;

        const penguin = byId('lookout');
        const fact = byId('fact');
        const facts = [
            "I'm Pip, Toney's trail guide. Tap me for a fun fact.",
            'I’m working toward my first muscle-up.',
            'I was a Chess Club officer at UCI.',
            'I’m originally from Whittier, California.',
            'A camping trip is on my 2027 list.'
        ];
        try {
            if (localStorage.getItem('tz-met-pip')) facts[0] = "Welcome back! Have you found my chessboard in the cabin?";
        } catch {}
        let index = 0, hide;
        penguin.disabled = false;
        penguin.onclick = () => {
            if (index === 0) {
                try { localStorage.setItem('tz-met-pip', '1'); } catch {}
            }
            fact.textContent = facts[index++ % facts.length];
            penguin.classList.toggle('tumble', index % 4 === 0);
            clearTimeout(hide);
            hide = setTimeout(() => { fact.textContent = ''; }, 4200);
        };
        const moon = byId('moon');
        moon.hidden = false;
        moon.onclick = () => {
            const sky = moon.parentNode;
            sky.classList.add('wish');
            setTimeout(() => sky.classList.remove('wish'), 1400);
        };

        const dialog = byId('explorer');
        const query = byId('query');
        const results = byId('results');
        const skills = [
            ['Vision', 'Python · PyTorch · ResNet-18', 'Detecting seven wireless faults from test equipment plots', 'rf.html'],
            ['AI evaluation', 'Hugging Face Transformers · Qwen2.5-VL · LLaVA', 'Testing how earlier answers affect pedestrian detection', 'vlm.html'],
            ['Cloud', 'AWS · Kubernetes · Docker · JMeter', 'Scaling and load testing a movie store', 'fabflix.html'],
            ['Web apps', 'React · TypeScript · FastAPI · SQLite', 'Building ToneyHQ to plan my day and study', '#sideWork']
        ];
        const map = dialog.querySelector('.constellation');
        const make = (tag, label) => {
            const node = document.createElement(tag);
            node.textContent = label;
            return node;
        };
        skills.forEach(([name, stack, example, target]) => {
            const star = make('button', name);
            star.onclick = () => {
                for (const other of map.querySelectorAll('button')) {
                    other.setAttribute('aria-pressed', String(other === star));
                }
                const link = make('a', example + ' →');
                link.href = target;
                byId('skillInfo').replaceChildren(make('strong', stack), link);
            };
            map.append(star);
        });
        map.querySelector('button').click();

        function openPanel(isMap) {
            byId('commandPanel').hidden = isMap;
            byId('mapPanel').hidden = !isMap;
            byId('explorerTitle').textContent = isMap ? 'Skills by project' : 'Find anything';
            if (!isMap) { query.value = ''; search(); }
            if (!dialog.open) dialog.showModal();
            (isMap ? map.querySelector('[aria-pressed="true"]') : query).focus();
        }
        const commands = [
            ['Featured projects', '#projects'], ['Draw a digit (neural network)', 'digits.html'],
            ['RF capture replay', 'rf.html#lab'],
            ['Pedestrian challenge', 'vlm.html#lab'], ['Load balancing simulator', 'fabflix.html#lab'], ['Experience', '#experience'], ['Education', '#education'],
            ['About me', '#about'], ['Contact', '#contact'], ['View resume', () => byId('resumeLink').click()],
            ['Skills by project', () => openPanel(true)], ['RF troubleshooting', 'rf.html'],
            ['Driving scene study', 'vlm.html'], ['FabFlix MovieMart', 'fabflix.html'],
            ['Side projects', '#sideWork'], ['Explore the globe', '#globeCard'],
            ['2027 goals', '#goals'], ['GitHub', 'https://github.com/toneyzhen'],
            ['Email Toney', document.querySelector('#contact a[href^="mailto:"]').href],
            ['Toggle daylight', () => sky.click()]
        ];
        function search() {
            results.replaceChildren();
            for (const [label, action] of commands) {
                if (!label.toLowerCase().includes(query.value.trim().toLowerCase())) continue;
                const item = make(typeof action === 'string' ? 'a' : 'button', label);
                if (typeof action === 'string') {
                    item.href = action;
                    if (action.startsWith('https:')) {
                        item.target = '_blank';
                        item.rel = 'noopener';
                    }
                }
                else item.onclick = () => { dialog.close(); action(); };
                results.append(item);
            }
            if (!results.children.length) results.textContent = 'No matches. Try “projects” or “resume”.';
            results.scrollTop = 0;
        }
        dialog.addEventListener('click', e => {
            const link = e.target.closest('a');
            if (!link) return;
            dialog.close();
        });
        byId('commands').hidden = byId('skillsMap').hidden = false;
        byId('commands').onclick = () => openPanel(false);
        byId('skillsMap').onclick = () => openPanel(true);
        query.oninput = search;
        byId('commandPanel').onkeydown = e => {
            if (e.key === 'Enter' && e.target === query) results.firstElementChild?.click();
            if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
            e.preventDefault();
            const items = [query, ...results.children];
            const step = e.key === 'ArrowDown' ? 1 : -1;
            items[(items.indexOf(e.target) + step + items.length) % items.length].focus();
        };
        document.addEventListener('keydown', e => {
            if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
            if (document.querySelector('dialog[open]') && !dialog.open) return;
            e.preventDefault();
            if (dialog.open) dialog.close();
            else openPanel(false);
        });
    });
})();
