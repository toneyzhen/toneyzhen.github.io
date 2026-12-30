// Tell the CSS how tall the sticky header really is (it grows when the nav wraps),
// so jumping to a section never leaves its title underneath it
(function () {
    const header = document.querySelector('header');
    if (!header) return;
    const sync = () => document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
    if ('ResizeObserver' in window) new ResizeObserver(sync).observe(header);
    else { sync(); window.addEventListener('resize', sync); }
})();

// Mobile nav toggle
const navToggle = document.getElementById('navToggle');
const navMenu = document.getElementById('navMenu');
if (navToggle && navMenu) {
    navToggle.addEventListener('click', function() {
        const isOpen = navMenu.classList.toggle('open');
        navToggle.classList.toggle('open', isOpen);
        navToggle.setAttribute('aria-expanded', isOpen);
    });

    navMenu.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
            navMenu.classList.remove('open');
            navToggle.classList.remove('open');
            navToggle.setAttribute('aria-expanded', 'false');
        });
    });

    // Tapping the page or pressing Escape closes the open menu
    const dismiss = () => { if (navMenu.classList.contains('open')) navToggle.click(); };
    document.addEventListener('click', (e) => { if (!e.target.closest('header')) dismiss(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); });
}

// Links to a section: if the page changed height during the glide, glide again until the section is in place.
// Any input from the visitor cancels it, so it never fights their scrolling.
(function () {
    let target = null;
    document.addEventListener('click', (e) => {
        const link = e.target.closest('a[href^="#"]');
        target = !e.defaultPrevented && link && document.querySelector(link.hash);
    });
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((type) => {
        window.addEventListener(type, () => { target = null; }, { passive: true });
    });
    document.addEventListener('scrollend', () => {
        if (!target) return;
        const off = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
        if (Math.abs(off) < 2) target = null;
        else target.scrollIntoView();
    });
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
    let task = null; // the PDF.js loading task; destroying it frees the document and its worker
    let doc = null;
    let renderedWidth = 0;
    let visit = 0; // counts openings, so work from an earlier opening knows it's stale

    function showStatus(text, withLink) {
        const p = document.createElement('p');
        p.className = 'resume-status';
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

    async function render(mine = visit) {
        const width = Math.min(pages.clientWidth - 2 * parseFloat(getComputedStyle(pages).paddingLeft), 820);
        if (width <= 0 || Math.abs(width - renderedWidth) < 40) return;
        renderedWidth = width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const out = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            if (mine !== visit) return;
            const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(viewport.width * dpr);
            canvas.height = Math.floor(viewport.height * dpr);
            canvas.setAttribute('aria-hidden', 'true');
            await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] }).promise;

            const wrap = document.createElement('div');
            wrap.className = 'resume-page';
            wrap.setAttribute('role', 'img');
            wrap.setAttribute('aria-label', `Resume page ${n} of ${doc.numPages}`);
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
    }

    async function open() {
        dialog.showModal();
        const mine = ++visit;
        try {
            if (!doc) {
                showStatus('Loading resume…');
                const t = await loadDocument();
                if (mine !== visit) { t.destroy(); return; } // closed while loading
                task = t;
                doc = await task.promise;
                if (mine !== visit) return;
            }
            await render(mine);
        } catch (err) {
            if (mine !== visit) return;
            console.warn('Resume viewer:', err);
            renderedWidth = 0;
            showStatus("The resume couldn't be displayed here.", true);
        }
    }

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

    link.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return; // the visitor asked for a new tab or window
        e.preventDefault();
        open();
    });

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
    const projects = () => import('./demos.js?v=10');
    let personalLoaded = false;
    const personal = () => {
        if (personalLoaded) return;
        personalLoaded = true;
        import('./expedition.js?v=20');
        import('./cabin.js?v=7');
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
    near('[data-demo]', projects);
    near('#project-vlm, #sideWork, .log-strips, #about', personal);
    if (location.hash) {
        projects();
        personal();
    }
    document.querySelector('#navMenu').addEventListener('click', e => {
        if (e.target.hash === '#projects') projects();
        if (e.target.hash === '#about') personal();
    });
    document.getElementById('commands')?.addEventListener('click', personal, { once: true });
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
