// Tell the CSS how tall the sticky header really is (it grows when the nav wraps),
// so jumping to a section never leaves its title underneath it
(function () {
    const header = document.querySelector('header');
    if (!header) return;
    const sync = () => document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
    if ('ResizeObserver' in window) new ResizeObserver(sync).observe(header);
    else { sync(); window.addEventListener('resize', sync); }
})();

// Give the collapsed menu a visible focus destination before hiding its links.
const navToggle = document.getElementById('navToggle');
const navMenu = document.getElementById('navMenu');
function setMenu(open) {
    if (!open && navMenu.contains(document.activeElement) && navToggle.offsetWidth) navToggle.focus({preventScroll:true});
    navMenu.classList.toggle('open', open);
    navToggle.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', open);
}
navToggle.onclick = () => setMenu(!navMenu.classList.contains('open'));
document.addEventListener('click', e => {
    if (!navToggle.contains(e.target) && navMenu.classList.contains('open')) setMenu(false);
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && navMenu.classList.contains('open')) setMenu(false);
});
window.addEventListener('scroll', () => {
    if (navMenu.classList.contains('open')) setMenu(false);
}, {passive:true});
document.querySelector('nav').addEventListener('focusout', e => {
    if (navMenu.classList.contains('open') && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMenu(false);
});

// Keep the requested destination anchored while late demos, fonts and activity
// cards change its position. User input always takes precedence.
(() => {
    let target, frame, glide, restedAt;
    function align(behavior) {
        if (!target || !target.offsetWidth || document.querySelector('dialog[open]')) return;
        const offset = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
        if (Math.abs(offset) > 2) target.scrollIntoView({behavior});
    }
    // An instant correction would cut a clicked link's smooth scroll short, so
    // wait for the page to come to rest, then ease over whatever is left.
    function settle() {
        clearTimeout(glide);
        glide = setTimeout(() => {
            glide = 0;
            if (!target || scrollY === restedAt) return;
            restedAt = scrollY;
            align('auto');
            settle();
        }, 150);
    }
    function schedule() {
        if (glide) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => align('instant'));
    }
    function track() {
        target = document.getElementById(location.hash.slice(1));
        if (target?.closest('.lodge')) target = null;
        if (target) schedule();
    }
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        window.addEventListener(type, () => { target = null; }, {passive: true});
    }
    document.addEventListener('click', e => {
        const link = e.target.closest('a[href^="#"]');
        if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        target = document.getElementById(link.hash.slice(1));
        if (target?.closest('.lodge')) target = null;
        cancelAnimationFrame(frame);
        restedAt = undefined;
        settle();
    });
    window.addEventListener('scroll', () => { if (glide) settle(); }, {passive: true});
    window.addEventListener('hashchange', () => {
        // Native clicks already start a smooth scroll. Leave it alone unless
        // the document changes size underneath it.
        if (!target || target.id !== location.hash.slice(1)) track();
    });
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
    document.addEventListener('demoactivate', e => { target = e.target; });
    track();
})();

// Create falling snowflakes
function createSnowflakes() {
    const container = document.getElementById('snowflakes');
    const snowflakeCount = 10;
    
    for (let i = 0; i < snowflakeCount; i++) {
        const snowflake = document.createElement('div');
        snowflake.className = 'snowflake';
        snowflake.innerHTML = '❄';
        snowflake.style.left = Math.random() * 100 + '%';
        snowflake.style.animationDuration = (Math.random() * 3 + 5) + 's';
        snowflake.style.animationDelay = Math.random() * 5 + 's';
        snowflake.style.fontSize = (Math.random() * 6 + 7) + 'px';
        snowflake.style.opacity = Math.random() * 0.5 + 0.3;
        container.appendChild(snowflake);
    }
}

// Snowflakes are pure decoration, so skip them for visitors who ask for less motion
if (!navigator.connection?.saveData && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    createSnowflakes();

    // Pause animations that are out of sight. Snow shows only over the hero and footer; the sections cover it.
    if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
            entries.forEach((e) => e.target.classList.toggle('away', !e.isIntersecting));
            document.getElementById('snowflakes').classList.toggle('away', !document.querySelector('#home:not(.away), footer:not(.away)'));
        });
        document.querySelectorAll('#home, #contact, footer').forEach((node) => io.observe(node));

        // Get In Touch: the penguin sets off when the snow ridge comes into view, and starts over once the whole scene has left
        const scene = document.getElementById('contactScene');
        const ridge = document.getElementById('contactRidge');
        const start = (on) => { scene.classList.toggle('play', on); scene.classList.toggle('wait', !on); };
        start(false);
        const trek = new IntersectionObserver((entries) => entries.forEach((e) => {
            if (e.target === ridge ? e.isIntersecting : !e.isIntersecting) start(e.target === ridge);
        }));
        trek.observe(scene);
        trek.observe(ridge);
    }
}

// Marks the section being read in the menu. At the very bottom that's the last one, which is
// too short to ever reach the reading line.
(function () {
    const links = [...document.querySelectorAll('#navMenu a[href^="#"]')];
    let maxScroll = 0;
    let stops = [];
    let current = null;
    let ticking = false;

    function measure() {
        maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        stops = links
            .map((a) => [document.querySelector(a.hash), a])
            .filter(([el]) => el)
            .map(([el, a]) => [el.offsetTop, a]);
        update();
    }

    function update() {
        ticking = false;
        const progress = maxScroll > 0 ? Math.min(Math.max(window.scrollY / maxScroll, 0), 1) : 0;
        const line = progress > 0.995 ? Infinity : window.scrollY + window.innerHeight * 0.3;
        const link = stops.filter(([top]) => top <= line).pop()?.[1] || null;
        if (link === current) return;
        if (current) current.removeAttribute('aria-current');
        if (link) link.setAttribute('aria-current', 'location');
        current = link;
    }

    function onScroll() {
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => requestAnimationFrame(measure));
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
    else requestAnimationFrame(measure);
})();

// Resume: open in a pop-up on the page on every device. PDF.js draws the pages, since phone
// browsers can't show a PDF inside a page by themselves. It loads only on the first open.
(function () {
    const link = document.getElementById('resumeLink');
    const dialog = document.getElementById('resumeDialog');
    const pages = document.getElementById('resumePages');
    if (!link || !dialog || !pages || typeof dialog.showModal !== 'function') return;

    const pdfUrl = link.getAttribute('href');
    const mode = document.getElementById('resumeMode');
    let textView;
    dialog.addEventListener('click', e => {
        if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
    let task = null; // the PDF.js loading task; destroying it frees the document and its worker
    let doc = null;
    let renderedWidth = 0;
    let visit = 0; // counts openings, so work from an earlier opening knows it's stale

    function showStatus(text, withLink) {
        const p = document.createElement('p');
        p.className = 'resume-status';
        p.setAttribute('role','status');
        p.textContent = text;
        if (withLink) {
            const a = document.createElement('a');
            a.href = pdfUrl;
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = 'Open it in a new tab';
            p.append(' ', a, '.');
        }
        pages.replaceChildren(p);
    }

    // Starts loading the PDF. The returned task can be destroyed to stop PDF.js and free its memory.
    async function loadDocument() {
        const base = document.baseURI;
        const pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', base).href);
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', base).href;
        return pdfjs.getDocument({ url: new URL(pdfUrl, base).href });
    }

    // Reflow the same PDF on narrow screens. Keep its reading order and join
    // separately positioned text fragments on each line.
    async function textPage(page) {
        const article = document.createElement('article');
        article.className = 'resume-text';
        const {items} = await page.getTextContent();
        let line = '', indent, bulletIndent;
        function flush() {
            const text = line.trim();
            const last = article.lastElementChild;
            // A wrapped bullet may span several printed lines.
            if (last?.textContent.startsWith('\u2022') && indent > bulletIndent) {
                last.append(' ' + text);
            } else if (text) {
                if (text.startsWith('\u2022')) bulletIndent = indent;
                const heading = /^(Education|Skills|Experience|Projects)$/i.test(text);
                const node = document.createElement(heading ? 'h3' : 'p');
                node.textContent = text;
                article.append(node);
            }
            line = '';
        }
        for (const item of items) {
            if (item.str == null) continue;
            if (!line.trim() && item.str.trim()) indent = item.transform[4];
            line += item.str;
            if (item.hasEOL) flush();
        }
        flush();
        if (!article.childElementCount) throw Error('No PDF text available');
        return article;
    }

    async function render(mine = visit) {
        const width = Math.min(pages.clientWidth - 2 * parseFloat(getComputedStyle(pages).paddingLeft), 820);
        if (width <= 0 || Math.abs(width - renderedWidth) < 40) return;
        renderedWidth = width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const out = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            if (mine !== visit) return;
            if (textView) {
                out.push(await textPage(page));
                continue;
            }
            const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width * dpr);
            canvas.height = Math.floor(viewport.height * dpr);
            canvas.setAttribute('role', 'img');
            canvas.setAttribute('aria-label', `Resume page ${n} of ${doc.numPages}`);
            await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] }).promise;

            const wrap = document.createElement('div');
            wrap.className = 'resume-page';
            wrap.appendChild(canvas);

            // keep the PDF's own links clickable
            const annotations = await page.getAnnotations();
            annotations.filter((a) => a.subtype === 'Link' && a.url).forEach((a) => {
                const [x1, y1] = viewport.convertToViewportPoint(a.rect[0], a.rect[1]);
                const [x2, y2] = viewport.convertToViewportPoint(a.rect[2], a.rect[3]);
                const hit = document.createElement('a');
                hit.href = a.url;
                hit.target = '_blank';
                hit.rel = 'noopener';
                hit.setAttribute('aria-label', a.url.replace(/^mailto:/, 'Email '));
                Object.assign(hit.style, {
                    left: (Math.min(x1, x2) / viewport.width) * 100 + '%',
                    top: (Math.min(y1, y2) / viewport.height) * 100 + '%',
                    width: (Math.abs(x2 - x1) / viewport.width) * 100 + '%',
                    height: (Math.abs(y2 - y1) / viewport.height) * 100 + '%',
                });
                wrap.appendChild(hit);
            });
            out.push(wrap);
        }
        if (mine !== visit) return;
        pages.replaceChildren(...out);
        mode.disabled = false;
    }

    function setView(text) {
        textView = text;
        mode.textContent = text ? 'Page view' : 'Text view';
        renderedWidth = 0;
        pages.scrollTop = 0;
    }

    async function open() {
        setView(matchMedia('(max-width: 768px)').matches);
        mode.disabled = true;
        dialog.showModal();
        const mine = ++visit;
        try {
            if (!doc) {
                showStatus('Loading resume…');
                const t = await loadDocument();
                if (mine !== visit) { t.destroy(); return; } // closed while loading
                task = t;
                const loaded = await task.promise;
                if (mine !== visit) return;
                doc = loaded;
            }
            await render(mine);
        } catch (err) {
            if (mine !== visit) return;
            console.warn('Resume viewer:', err);
            renderedWidth = 0;
            showStatus("The resume couldn't be displayed here.", true);
        }
    }

    mode.onclick = async () => {
        setView(!textView);
        const mine = ++visit;
        try { await render(mine); }
        catch { if (mine === visit) showStatus('Unable to switch views.', true); }
    };

    // Closing frees the drawn pages and PDF.js, which together hold about 100 MB.
    // The PDF file itself stays in the browser's cache, so reopening is quick.
    dialog.addEventListener('close', () => {
        visit++;
        pages.replaceChildren();
        renderedWidth = 0;
        doc = null;
        if (task) {
            task.destroy();
            task = null;
        }
    });

    function openResume(e) {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return; // the visitor asked for a new tab or window
        e.preventDefault();
        if (navMenu.classList.contains('open')) setMenu(false);
        open();
    }
    link.addEventListener('click', openResume);
    document.querySelector('.quick-resume').addEventListener('click', openResume);

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (!dialog.open || !doc) return;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { render().catch(() => {}); }, 250);
    });
})();

(() => {
    const button = document.getElementById('copyEmail');
    const link = document.querySelector('#contact a[href^="mailto:"]');
    const email = link.pathname;
    const status = button.querySelector('[role="status"]');
    let reset;
    button.hidden = false;
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(email);
            status.textContent = 'Email copied!';
            button.classList.add('copied');
            clearTimeout(reset);
            reset = setTimeout(() => { button.classList.remove('copied'); status.textContent = 'Copy email'; }, 2500);
        } catch {
            window.prompt('Copy this email address', email);
        }
    });
})();


// Load the two interactive sections independently. Direct links can skip the hero.
(() => {
    const projects = () => import('./demos.js?v=13').catch(() => {
        document.getElementById('demoStatus').textContent = 'Interactive previews unavailable. The charts and case studies are still available.';
    });
    const personal = () => {
        import('./expedition.js?v=25').catch(() => {
            document.getElementById('cabinStatus').textContent = 'Some cabin activities could not load. Refresh to try again.';
        });
        import('./cabin.js?v=12').catch(() => {
            document.getElementById('cabinStatus').textContent = 'The cabin controls could not load. Refresh to try again.';
        });
    };
    const near = (selector, start) => {
        if (!window.IntersectionObserver) return start();
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            observer.disconnect();
            start();
        }, {rootMargin: '360px 0px'});
        document.querySelectorAll(selector).forEach(node => observer.observe(node));
    };
    // Keep narrow cards compact until a visitor requests the demo.
    const compact = matchMedia('(max-width: 899px)');
    for (const box of document.querySelectorAll('.project-img[data-demo]')) {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'demo-toggle';
        box.id = 'demo-' + box.dataset.demo;
        toggle.setAttribute('aria-controls', box.id);
        const title = box.closest('article').querySelector('h3').textContent;
        let expanded = false;
        function sync() {
            toggle.hidden = !compact.matches;
            box.hidden = compact.matches && !expanded;
            const preview = box.classList.contains('unavailable') || document.getElementById('demoStatus').textContent;
            toggle.textContent = (box.hidden ? 'Show ' : 'Hide ') + (preview ? 'static preview' : 'interactive demo');
            toggle.setAttribute('aria-label', toggle.textContent + ' for ' + title);
            toggle.setAttribute('aria-expanded', String(!box.hidden));
            if (toggle.isConnected && !box.hidden) {
                projects().then(() => {
                    box.dispatchEvent(new Event('builddemo'));
                    if (!box.classList.contains('is-demo') && !box.hasAttribute('aria-busy')) {
                        toggle.textContent = 'Hide static preview';
                        toggle.setAttribute('aria-label', toggle.textContent + ' for ' + title);
                    }
                });
            }
        }
        sync();
        box.before(toggle);
        toggle.onclick = () => { expanded = !expanded; sync(); };
        compact.addEventListener('change', sync);
    }
    near('.project-img[data-demo]', projects);
    document.querySelector('[data-view="sideViewer"]').addEventListener('click', projects, {once:true});
    near('#project-vlm, #sideWork, .log-strips, #about', personal);
    // Any jump to a section, from the menu, the search box or a shared link, needs both ready.
    const jump = () => {
        if (!location.hash) return;
        if (!compact.matches) projects();
        personal();
    };
    jump();
    window.addEventListener('hashchange', jump);
})();

// Animate each illustration once as it comes into view.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const artwork = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add('running');
            artwork.unobserve(entry.target);
        }
    }, { threshold: 0.35 });
    document.querySelectorAll('.work-art').forEach(figure => artwork.observe(figure));
}
