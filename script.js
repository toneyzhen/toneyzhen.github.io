// Tell the CSS how tall the sticky header really is (it grows when the nav wraps),
// so jumping to a section never leaves its title underneath it
(function () {
    const header = document.querySelector('header');
    if (!header) return;
    const sync = () => document.documentElement.style.setProperty('--header-h', header.offsetHeight + 'px');
    sync();
    if ('ResizeObserver' in window) new ResizeObserver(sync).observe(header);
    else window.addEventListener('resize', sync);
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
        target = link && document.querySelector(link.hash);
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
    const snowflakeCount = 15;
    
    for (let i = 0; i < snowflakeCount; i++) {
        const snowflake = document.createElement('div');
        snowflake.className = 'snowflake';
        snowflake.innerHTML = '❄';
        snowflake.style.left = Math.random() * 100 + '%';
        snowflake.style.animationDuration = (Math.random() * 3 + 5) + 's';
        snowflake.style.animationDelay = Math.random() * 5 + 's';
        snowflake.style.fontSize = (Math.random() * 10 + 15) + 'px';
        snowflake.style.opacity = Math.random() * 0.5 + 0.3;
        container.appendChild(snowflake);
    }
}

// Snowflakes are pure decoration, so skip them for visitors who ask for less motion
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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

// Scroll penguin: waddles along the bottom edge as you scroll; click it to slide back to the top
function createScrollPenguin() {
    const track = document.createElement('div');
    track.className = 'scroll-track';
    track.setAttribute('aria-hidden', 'true');
    track.innerHTML = '<div class="scroll-track-fill"></div>';

    const penguin = document.createElement('button');
    penguin.type = 'button';
    penguin.className = 'scroll-penguin';
    penguin.title = 'Drag to scroll, click to go back to top';
    penguin.setAttribute('aria-label', 'Scroll position. Drag or use arrow keys to scroll, click to go back to top');
    penguin.innerHTML = `
        <div class="scroll-penguin-facing">
            <svg viewBox="0 0 40 44" aria-hidden="true">
                <ellipse cx="14" cy="41.5" rx="5" ry="2.2" fill="#ffa726"/>
                <ellipse cx="25" cy="41.5" rx="5" ry="2.2" fill="#ffa726"/>
                <ellipse cx="19" cy="24" rx="14" ry="17" fill="#1f2d3d"/>
                <ellipse cx="22.5" cy="27" rx="9" ry="13" fill="#ffffff"/>
                <ellipse cx="12" cy="26" rx="4" ry="10" fill="#15202b" transform="rotate(12 12 26)"/>
                <circle cx="25" cy="14" r="2.4" fill="#ffffff"/>
                <circle cx="25.9" cy="14" r="1.2" fill="#111111"/>
                <polygon points="30,15 38,17.5 30,20" fill="#ffa726"/>
            </svg>
        </div>`;

    document.body.appendChild(track);
    document.body.appendChild(penguin);

    const fill = track.firstElementChild;
    let lastY = window.scrollY;
    let walkTimer = null;
    let ticking = false;
    let arrived = false;

    // Sizes are measured when the page changes size, not on every scroll, which made scrolling stutter
    let maxScroll = 0;
    let travel = 0;
    let stops = []; // [top of section, its menu link]
    const links = [...document.querySelectorAll('#navMenu a[href^="#"]')];
    function measure() {
        maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        travel = window.innerWidth - penguin.offsetWidth - 8;
        stops = links.map((a) => [document.querySelector(a.hash).offsetTop, a]);
        update();
    }

    // Marks the section being read in the menu. At the very bottom that's the last one, which is
    // too short to ever reach the reading line.
    let current = null;
    function markSection(progress) {
        const line = progress > 0.995 ? Infinity : window.scrollY + window.innerHeight * 0.3;
        const link = stops.filter(([top]) => top <= line).pop()?.[1] || null;
        if (link === current) return;
        if (current) current.removeAttribute('aria-current');
        if (link) link.setAttribute('aria-current', 'location');
        current = link;
    }

    function update() {
        ticking = false;
        const progress = maxScroll > 0 ? Math.min(Math.max(window.scrollY / maxScroll, 0), 1) : 0;
        markSection(progress);

        penguin.style.transform = `translateX(${4 + progress * travel}px)`;
        fill.style.transform = `scaleX(${progress})`;

        const y = window.scrollY;
        if (y !== lastY) {
            penguin.classList.toggle('facing-left', y < lastY);
            lastY = y;
        }

        const atEnd = progress > 0.995;
        if (atEnd && !arrived) {
            penguin.classList.remove('walking');
            // restart the hop animation
            penguin.classList.remove('arrived');
            void penguin.offsetWidth;
            penguin.classList.add('arrived');
        } else if (!atEnd) {
            penguin.classList.remove('arrived');
        }
        arrived = atEnd;
    }

    function onScroll() {
        if (!arrived) penguin.classList.add('walking');
        clearTimeout(walkTimer);
        walkTimer = setTimeout(() => penguin.classList.remove('walking'), 150);
        if (!ticking) {
            ticking = true;
            requestAnimationFrame(update);
        }
    }

    // Drag the penguin left/right to scrub through the page, like a scrollbar thumb
    let drag = null;

    function scrollToProgress(progress) {
        const clamped = Math.min(Math.max(progress, 0), 1);
        window.scrollTo({ top: clamped * maxScroll, behavior: 'auto' });
    }

    penguin.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const rect = penguin.getBoundingClientRect();
        drag = { startX: e.clientX, grabOffset: e.clientX - rect.left, moved: false };
        penguin.setPointerCapture(e.pointerId);
    });

    penguin.addEventListener('pointermove', (e) => {
        if (!drag) return;
        if (!drag.moved && Math.abs(e.clientX - drag.startX) < 5) return;
        if (!drag.moved) {
            drag.moved = true;
            penguin.classList.add('dragging');
        }
        scrollToProgress((e.clientX - drag.grabOffset - 4) / travel);
    });

    function endDrag() {
        if (!drag) return;
        penguin.classList.remove('dragging');
        // keep the flag until the click event that follows pointerup has been ignored
        setTimeout(() => { drag = null; }, 0);
    }
    penguin.addEventListener('pointerup', endDrag);
    penguin.addEventListener('pointercancel', endDrag);

    penguin.addEventListener('click', () => {
        if (drag && drag.moved) return;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });

    // Keyboard: arrows nudge the penguin, Home/End jump to the ends
    penguin.addEventListener('keydown', (e) => {
        if (maxScroll <= 0) return;
        const progress = window.scrollY / maxScroll;
        const steps = { ArrowRight: 0.05, ArrowDown: 0.05, ArrowLeft: -0.05, ArrowUp: -0.05 };
        if (e.key in steps) scrollToProgress(progress + steps[e.key]);
        else if (e.key === 'Home') scrollToProgress(0);
        else if (e.key === 'End') scrollToProgress(1);
        else return;
        e.preventDefault();
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => requestAnimationFrame(measure));
    if ('ResizeObserver' in window) new ResizeObserver(measure).observe(document.body);
    measure();
}

createScrollPenguin();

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
