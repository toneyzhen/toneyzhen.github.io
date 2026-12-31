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
            document.querySelector('meta[name=theme-color]').content = root.classList.contains('day') ? '#f8fbfc' : '#071525';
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
            if (!dialog.open) {
                if (document.activeElement === document.body) byId('commands').focus({preventScroll:true});
                dialog.showModal();
            }
            (isMap ? map.querySelector('[aria-pressed="true"]') : query).focus();
        }
        const commands = [
            ['Featured projects', '#projects', 'portfolio work'],
            ['Experience', '#experience', 'research internship UCI Pan UC Irvine FGDC Federal Geographic Data Committee LAMMPS NumPy SciPy Matplotlib'],
            ['Education', '#education', 'SJSU San Jose State UCI UC Irvine masters degree school graduation'],
            ['About me', '#about', 'cabin hobbies'],
            ['Contact', '#contact', 'get in touch hire'],
            ['View resume', () => byId('resumeLink').click(), 'cv download pdf'],
            ['Skills by project', () => openPanel(true), 'tech stack technologies'],
            ['RF troubleshooting', 'rf.html', 'AI RF troubleshooting assistant wireless signal fault detection faults machine learning computer vision Python PyTorch scikit-learn CNN ResNet deep learning'],
            ['Driving scene study', 'vlm.html', 'when AI misses pedestrians memory made these models worse AV hallucination study machine learning research VLM vision language models Qwen LLaVA Python'],
            ['FabFlix MovieMart', 'fabflix.html', 'AWS Docker Kubernetes Java MySQL full stack movie store'],
            ['Draw a digit', 'digits.html', 'neural network classifier machine learning'],
            ['RF capture replay', 'rf.html#lab', 'explore captures'],
            ['Pedestrian challenge', 'vlm.html#lab', 'driving'],
            ['Load balancing simulator', 'fabflix.html#lab', 'traffic'],
            ['Side projects', '#sideWork'],
            ['ToneyHQ', () => document.querySelector('[data-view="sideViewer"]').click(), 'dashboard React TypeScript FastAPI SQLite Python'],
            ['Health Optimizer', document.querySelector('#sideWork a').href, 'healthoptimizer sleep workouts meals'],
            ['Bookshelf', '#bookshelf', 'books reading Goodreads'],
            ['2027 goals', '#goals', 'vision board'],
            ['Record player', '#musicCard', 'music Spotify artists tracks'],
            ['Laptop', '#laptop', 'ToneyHQ'],
            ['Explore the globe', '#globeCard', 'travel places'],
            ['Chessboard', '#puzzle', 'chess puzzle'],
            ['Meet Pip', '#pip', 'penguin'],
            ['GitHub', byId('ghCard').querySelector('a').href, 'code profile'],
            ['LinkedIn', document.querySelector('#contact a[href*="linkedin"]').href, 'profile'],
            ['Chess.com', byId('puzzle').querySelector('a').href],
            ['Email Toney', document.querySelector('#contact a[href^="mailto:"]').href, 'mail contact'],
            ['Toggle daylight', () => sky.click(), 'dark light night mode theme']
        ];
        const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
        // Allow a single typo for longer words, without fuzzy-matching acronyms.
        function closeWord(a,b) {
            if (a.length < 5 || Math.abs(a.length-b.length) > 1) return false;
            let i = 0;
            while (i < a.length && a[i] === b[i]) i++;
            if (a.length !== b.length) return a.slice(i + (a.length>b.length)) === b.slice(i + (b.length>a.length));
            return a.slice(i+1) === b.slice(i+1) ||
                (a[i] === b[i+1] && b[i] === a[i+1] && a.slice(i+2) === b.slice(i+2));
        }
        function search() {
            results.replaceChildren();
            const term = normalize(query.value);
            const words = query.value.trim().split(/\s+/).map(normalize).filter(Boolean);
            const matches = [];
            for (const [label, action, keywords = ''] of commands) {
                const name = normalize(label);
                let rank = name === term ? 0 : name.startsWith(term) ? 1 : name.includes(term) ? 2 : 3;
                const haystack = name + ' ' + normalize(keywords);
                if (rank === 3 && !words.every(word => haystack.includes(word))) {
                    if (!label.split(' ').some(word => closeWord(term,normalize(word)))) continue;
                    rank = 4;
                }
                matches.push({label, action, rank});
            }
            for (const {label, action} of matches.sort((a,b) => a.rank - b.rank)) {
                const item = make(typeof action === 'string' ? 'a' : 'button', label);
                if (typeof action === 'string') {
                    item.href = action;
                    if (action.startsWith('https:')) {
                        item.target = '_blank';
                        item.rel = 'noopener';
                    }
                }
                else item.onclick = () => { dialog.close(); action(); };
                const category = typeof action === 'function' ? 'Action'
                    : action.startsWith('https:') ? 'External link'
                    : action.startsWith('#') ? (byId(action.slice(1))?.closest('.lodge') ? 'Cabin' : 'Section')
                    : action.startsWith('mailto:') ? 'Email' : 'Project';
                item.append(make('small', category));
                results.append(item);
            }
            if (!results.children.length) results.textContent = 'No matches. Try “projects” or “resume”.';
            byId('searchStatus').textContent = matches.length === 1 ? '1 result' : matches.length + ' results';
            results.scrollTop = 0;
        }
        dialog.addEventListener('click', e => {
            const link = e.target.closest('a');
            if (!link) return;
            dialog.close();
        });
        byId('commands').classList.toggle('mac', /Mac|iPhone|iPad/.test(navigator.platform));
        byId('commands').hidden = byId('skillsMap').hidden = false;
        byId('commands').onclick = () => openPanel(false);
        byId('skillsMap').onclick = () => openPanel(true);
        query.oninput = search;
        byId('commandPanel').onkeydown = e => {
            if (e.key === 'Escape' && !e.isComposing) {
                e.preventDefault();
                dialog.close();
                return;
            }
            if (e.key === 'Enter' && e.target === query && !e.isComposing) {
                e.preventDefault();
                results.firstElementChild?.click();
            }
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
