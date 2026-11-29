// Expedition Log: bookshelf (Goodreads), globe of places visited, and Last.fm listening.

(function () {
    'use strict';

    // Last.fm's read-only API key is meant to be used in the browser. Create one at
    // https://www.last.fm/api/account/create and paste the "API key" (not the shared secret) here.
    const LASTFM = { user: 'toney562', apiKey: '7454f6c38ac3e0ce8887c2ecc22f99d2' };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const $ = (id) => document.getElementById(id);

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    const scripts = {};
    function loadScript(src) {
        if (!scripts[src]) {
            scripts[src] = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = src;
                s.onload = resolve;
                s.onerror = () => reject(new Error('Could not load ' + src));
                document.head.appendChild(s);
            });
        }
        return scripts[src];
    }

    function hash(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
        return h;
    }

    // Close a dialog when its backdrop or close button is clicked
    document.querySelectorAll('.log-dialog').forEach((dialog) => {
        dialog.addEventListener('click', (e) => {
            if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
        });
    });

    function whenNear(element, callback) {
        if (!('IntersectionObserver' in window)) return callback();
        const io = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                io.disconnect();
                callback();
            }
        }, { rootMargin: '400px' });
        io.observe(element);
    }

    /* ------------------------------------------------------------------ */
    /* Bookshelf                                                           */
    /* ------------------------------------------------------------------ */

    const SPINE_COLORS = ['#1e3a5f', '#2b4c7e', '#1f5f5b', '#4a3b6b', '#5b2f4a', '#2f5d43', '#6b4a2b', '#283655', '#7a3b3b', '#3d5a6c'];
    let books = [];
    let bookIndex = 0;
    let rotY = 25;
    let rotX = -4;

    function spineColor(book) {
        return SPINE_COLORS[hash(book.title + book.author) % SPINE_COLORS.length];
    }

    function renderShelf(data) {
        const shelf = $('shelf');
        const reading = (data.currentlyReading || []).map((b) => ({ ...b, reading: true }));
        books = reading.concat(data.read || []);

        if (!books.length) {
            for (let i = 0; i < 9; i++) {
                const ghost = el('span', 'shelf-book ghost');
                ghost.style.height = 110 + (i * 37) % 45 + 'px';
                ghost.style.width = 24 + (i * 13) % 14 + 'px';
                ghost.setAttribute('aria-hidden', 'true');
                shelf.appendChild(ghost);
            }
            $('shelfEmpty').hidden = false;
            shelf.classList.add('is-empty');
            return;
        }

        $('shelfEmpty').remove();
        books.forEach((book, i) => {
            const spine = el('button', 'shelf-book' + (book.reading ? ' reading' : ''));
            spine.type = 'button';
            spine.style.setProperty('--spine', spineColor(book));
            spine.style.height = 70 + (hash(book.title) % 22) + '%'; // books scale with the shelf's height
            spine.style.width = Math.max(24, Math.min(40, Math.round((book.pages || 320) / 12))) + 'px';
            spine.setAttribute('aria-label', `${book.title} by ${book.author}${book.reading ? ' (reading now)' : ''}`);
            spine.title = book.title;
            spine.appendChild(el('span', null, book.title));
            spine.addEventListener('click', () => openBook(i));
            shelf.appendChild(spine);
        });

        const meta = [];
        if (reading.length) meta.push(`${reading.length} reading`);
        if (data.read && data.read.length) meta.push(`${data.read.length} read`);
        $('shelfMeta').textContent = meta.join(' · ');
    }

    function setBookTransform() {
        $('book3d').style.transform = `rotateX(${rotX}deg) rotateY(${rotY}deg)`;
        updateFlipLabel();
    }

    function fillBook(book) {
        const scene = $('bookScene');
        const depth = Math.max(22, Math.min(56, Math.round((book.pages || 320) / 9)));
        scene.style.setProperty('--d', depth + 'px');
        scene.style.setProperty('--spine', spineColor(book));

        const front = $('bookFront');
        front.replaceChildren();
        if (book.cover) {
            const img = el('img');
            img.src = book.cover;
            img.alt = '';
            img.draggable = false; // let a drag turn the book instead of picking up the picture
            img.onerror = () => front.replaceChildren(madeCover(book));
            front.appendChild(img);
        } else {
            front.appendChild(madeCover(book));
        }

        $('bookSpine').textContent = book.title;

        const back = $('bookBack');
        back.replaceChildren();
        if (book.reading) {
            back.appendChild(el('strong', null, 'Reading now'));
        } else if (book.rating) {
            const stars = el('span', 'book-stars', '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating));
            stars.setAttribute('aria-label', `${book.rating} out of 5 stars`);
            back.appendChild(stars);
        }
        const when = book.readAt ? 'Finished ' + formatMonth(book.readAt) : '';
        const details = [when, book.pages ? book.pages + ' pages' : ''].filter(Boolean).join(' · ');
        if (details) back.appendChild(el('span', null, details));
        back.appendChild(el('p', 'review', book.review || 'No notes yet. Ask me about it!'));

        $('bookTitle').textContent = book.title;
        $('bookAuthor').textContent = book.author;
        $('bookNotes').hidden = !book.review;
        $('bookNotesText').textContent = book.review || '';
        $('bookNotes').scrollTop = 0;
        $('bookPrev').disabled = bookIndex === 0;
        $('bookNext').disabled = bookIndex === books.length - 1;
    }

    function madeCover(book) {
        const cover = el('div', 'made-cover');
        const title = el('strong', null, book.title);
        // the CSS sizes the title so this many characters fit on one line
        const longestWord = Math.max(...book.title.split(/\s+/).map((w) => w.length));
        title.style.setProperty('--title-chars', Math.max(longestWord, 9));
        cover.appendChild(title);
        cover.appendChild(el('small', null, book.author));
        return cover;
    }

    function formatMonth(iso) {
        const d = new Date(iso + 'T12:00:00');
        return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
    }

    function openBook(i) {
        bookIndex = i;
        // start edge-on, like it was just pulled off the shelf, then turn to the cover
        rotY = reduceMotion ? 25 : 90;
        rotX = -4;
        const book3d = $('book3d');
        book3d.style.transition = 'none';
        setBookTransform();
        fillBook(books[i]);
        const dialog = $('bookDialog');
        if (!dialog.open) dialog.showModal();
        void book3d.offsetWidth;
        book3d.style.transition = '';
        rotY = 25;
        requestAnimationFrame(setBookTransform);
    }

    function showBook(i) {
        if (i < 0 || i >= books.length) return;
        bookIndex = i;
        fillBook(books[i]);
        rotY = 25;
        rotX = -4;
        setBookTransform();
    }

    function showingBack() {
        const r = ((rotY % 360) + 360) % 360;
        return r > 90 && r < 270;
    }

    function updateFlipLabel() {
        $('bookFlip').textContent = showingBack() ? 'Show the cover' : 'Flip it over';
    }

    $('bookFlip').addEventListener('click', () => {
        rotY += 180;
        setBookTransform();
    });
    $('bookPrev').addEventListener('click', () => showBook(bookIndex - 1));
    $('bookNext').addEventListener('click', () => showBook(bookIndex + 1));
    $('bookDialog').addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') showBook(bookIndex - 1);
        else if (e.key === 'ArrowRight') showBook(bookIndex + 1);
    });

    // Drag to turn the book
    (function () {
        const scene = $('bookScene');
        let drag = null;
        scene.addEventListener('dragstart', (e) => e.preventDefault());
        scene.addEventListener('pointerdown', (e) => {
            e.preventDefault(); // no text selection or image drag while turning the book
            drag = { x: e.clientX, y: e.clientY, rotY, rotX };
            scene.setPointerCapture(e.pointerId);
            scene.classList.add('dragging');
        });
        scene.addEventListener('pointermove', (e) => {
            if (!drag) return;
            rotY = drag.rotY + (e.clientX - drag.x) * 0.6;
            rotX = Math.max(-30, Math.min(30, drag.rotX - (e.clientY - drag.y) * 0.3));
            setBookTransform();
        });
        const end = () => {
            drag = null;
            scene.classList.remove('dragging');
        };
        scene.addEventListener('pointerup', end);
        scene.addEventListener('pointercancel', end);
    })();

    fetch('data/books.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then(renderShelf)
        .catch(() => renderShelf({}));

    /* ------------------------------------------------------------------ */
    /* Globe                                                               */
    /* ------------------------------------------------------------------ */

    const VISITED_FILL = 'rgba(45, 212, 191, 0.85)';
    let places = [];
    let geoPromise = null;

    function loadGeo() {
        if (!geoPromise) {
            geoPromise = Promise.all([
                loadScript('vendor/topojson-client.min.js'),
                fetch('vendor/countries-110m.json').then((r) => r.json()),
                fetch('vendor/states-10m.json').then((r) => r.json()),
            ]).then(([, world, us]) => ({
                countries: topojson.feature(world, world.objects.countries).features
                    .map((f) => Object.assign(f, { kind: 'country' })),
                states: topojson.feature(us, us.objects.states).features
                    .map((f) => Object.assign(f, { kind: 'state' })),
            }));
        }
        return geoPromise;
    }

    function isVisited(f) {
        return places.some((p) => p.name === f.properties.name && (p.type === 'state') === (f.kind === 'state'));
    }

    function renderPlaces(data) {
        places = data.places || [];
        const states = places.filter((p) => p.type === 'state');
        const countries = places.filter((p) => p.type === 'country');
        const countryCount = countries.length + (states.length ? 1 : 0);
        const meta = `${states.length} states · ${countryCount} countries`;
        $('globeMeta').textContent = meta;
        $('globePanelMeta').textContent = meta;

        const list = $('placeList');
        list.replaceChildren();
        if (states.length) {
            list.appendChild(el('strong', null, 'US: '));
            list.appendChild(document.createTextNode(states.map((p) => p.name).join(', ')));
        }
        if (countries.length) {
            if (states.length) list.appendChild(el('br'));
            list.appendChild(el('strong', null, 'Abroad: '));
            list.appendChild(document.createTextNode(countries.map((p) => p.name).join(', ')));
        }

        const chips = $('globeChips');
        [['United States', states], ['Abroad', countries]].forEach(([label, group]) => {
            if (!group.length) return;
            const wrap = el('div', 'chip-group');
            wrap.appendChild(el('h4', null, label));
            const row = el('div', 'chips');
            group.forEach((p) => {
                const chip = el('button', 'chip', p.name);
                chip.type = 'button';
                chip.dataset.place = p.name;
                chip.setAttribute('aria-pressed', 'false');
                chip.addEventListener('click', () => selectPlace(p.name));
                row.appendChild(chip);
            });
            wrap.appendChild(row);
            chips.appendChild(wrap);
        });

        whenNear($('globeCard'), startPreview);
    }

    // Small spinning globe drawn on a 2D canvas, so the 3D library only loads on click
    function startPreview() {
        const canvas = $('globeCanvas');
        const ctx = canvas.getContext('2d');
        let lon0 = -98;
        const lat0 = 28;
        let running = false;
        let visible = true;
        let last = 0;

        function size() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = canvas.clientWidth * dpr;
            canvas.height = canvas.clientHeight * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        // The map is turned into ready-to-draw numbers once, when it loads, instead of every
        // frame: each point keeps the sine and cosine of its longitude and latitude, detail
        // smaller than a pixel at this size is dropped, and each shape remembers roughly where
        // it is so shapes on the far side can be skipped. Turning the globe is then just
        // multiplication, which keeps the spin cheap on phones.
        const RAD = Math.PI / 180;
        const MIN_STEP = 0.3; // degrees; about a third of a pixel on the preview
        let shapes = null;

        function prepare(features) {
            const out = [];
            for (const f of features) {
                const g = f.geometry;
                if (!g) continue;
                const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
                for (const rings of polys) {
                    let sx = 0, sy = 0, sz = 0;
                    const packed = rings.map((ring) => {
                        const pts = [];
                        let lastLon = Infinity, lastLat = Infinity;
                        ring.forEach(([lon, lat], i) => {
                            if (i > 0 && i < ring.length - 1 && Math.abs(lon - lastLon) + Math.abs(lat - lastLat) < MIN_STEP) return;
                            lastLon = lon;
                            lastLat = lat;
                            const l = lon * RAD, ph = lat * RAD;
                            const sl = Math.sin(l), cl = Math.cos(l), sp = Math.sin(ph), cp = Math.cos(ph);
                            pts.push(sl, cl, sp, cp);
                            sx += cp * cl; sy += cp * sl; sz += sp;
                        });
                        return new Float32Array(pts);
                    });
                    const len = Math.hypot(sx, sy, sz) || 1;
                    const center = [sx / len, sy / len, sz / len];
                    // the widest angle from the shape's middle to any of its points
                    let minDot = 1;
                    for (const pts of packed) {
                        for (let i = 0; i < pts.length; i += 4) {
                            const d = pts[i + 3] * pts[i + 1] * center[0] + pts[i + 3] * pts[i] * center[1] + pts[i + 2] * center[2];
                            if (d < minDot) minDot = d;
                        }
                    }
                    // skip test: hidden when the middle is more than 90 degrees plus that angle away.
                    // Shapes wider than a hemisphere (reach 2) are always drawn.
                    out.push({ rings: packed, center, reach: minDot < 0 ? 2 : Math.sqrt(1 - minDot * minDot) });
                }
            }
            return out;
        }

        // Adds one shape to the current path. Shapes that share colors are drawn as one path
        // with a single fill and stroke, which is far cheaper than one fill per country.
        function traceShape(shape, cx, cy, r, sinL0, cosL0, sinLon0, cosLon0, view) {
            // entirely on the far side: nothing to draw
            const facing = shape.center[0] * view[0] + shape.center[1] * view[1] + shape.center[2] * view[2];
            if (facing < -shape.reach) return false;
            // a shape with no point facing us is left out, or its outline squashed onto the
            // globe's edge could fill the whole disc (Antarctica seen from above)
            let any = false;
            for (const pts of shape.rings) {
                for (let i = 0; i < pts.length && !any; i += 4) {
                    if (sinL0 * pts[i + 2] + cosL0 * pts[i + 3] * (pts[i + 1] * cosLon0 + pts[i] * sinLon0) > 0) any = true;
                }
            }
            if (!any) return false;
            for (const pts of shape.rings) {
                for (let i = 0; i < pts.length; i += 4) {
                    const sl = pts[i], cl = pts[i + 1], sp = pts[i + 2], cp = pts[i + 3];
                    const sinLam = sl * cosLon0 - cl * sinLon0;
                    const cosLam = cl * cosLon0 + sl * sinLon0;
                    let x = cp * sinLam;
                    let y = cosL0 * sp - sinL0 * cp * cosLam;
                    if (sinL0 * sp + cosL0 * cp * cosLam <= 0) {
                        const d = Math.hypot(x, y) || 1;
                        x /= d;
                        y /= d;
                    }
                    if (i === 0) ctx.moveTo(cx + x * r, cy - y * r);
                    else ctx.lineTo(cx + x * r, cy - y * r);
                }
                ctx.closePath();
            }
            return any;
        }

        // The glow and the ocean never change, so they're painted once per size and copied in
        let backdrop = null;
        function paintBackdrop(w, h, cx, cy, r) {
            const dpr = canvas.width / w;
            backdrop = document.createElement('canvas');
            backdrop.width = canvas.width;
            backdrop.height = canvas.height;
            const b = backdrop.getContext('2d');
            b.setTransform(dpr, 0, 0, dpr, 0, 0);
            const glow = b.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.25);
            glow.addColorStop(0, 'rgba(125, 211, 252, 0.25)');
            glow.addColorStop(1, 'rgba(125, 211, 252, 0)');
            b.fillStyle = glow;
            b.fillRect(0, 0, w, h);
            const ocean = b.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
            ocean.addColorStop(0, '#12305a');
            ocean.addColorStop(1, '#071429');
            b.beginPath();
            b.arc(cx, cy, r, 0, Math.PI * 2);
            b.fillStyle = ocean;
            b.fill();
        }

        function draw() {
            const w = canvas.clientWidth;
            const h = canvas.clientHeight;
            const r = Math.min(w, h) / 2 - 14;
            const cx = w / 2;
            const cy = h / 2 - 6;
            if (!backdrop || backdrop.width !== canvas.width || backdrop.height !== canvas.height) paintBackdrop(w, h, cx, cy, r);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(backdrop, 0, 0);
            ctx.restore();

            if (shapes) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.clip();
                ctx.lineWidth = 0.6;
                const sinL0 = Math.sin(lat0 * RAD), cosL0 = Math.cos(lat0 * RAD);
                const sinLon0 = Math.sin(lon0 * RAD), cosLon0 = Math.cos(lon0 * RAD);
                const view = [cosL0 * cosLon0, cosL0 * sinLon0, sinL0];
                for (const group of shapes) {
                    ctx.beginPath();
                    let any = false;
                    for (const shape of group.shapes) {
                        if (traceShape(shape, cx, cy, r, sinL0, cosL0, sinLon0, cosLon0, view)) any = true;
                    }
                    if (!any) continue;
                    ctx.fillStyle = group.fill;
                    ctx.fill('evenodd');
                    ctx.strokeStyle = group.stroke;
                    ctx.stroke();
                }
                ctx.restore();
            }

            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        function frame(t) {
            if (!running) return;
            if (t - last > 33) {
                lon0 -= 0.25;
                last = t;
                draw();
            }
            requestAnimationFrame(frame);
        }

        function updateRunning() {
            const should = !reduceMotion && visible && !document.hidden && !$('globeDialog').open;
            if (should && !running) {
                running = true;
                requestAnimationFrame(frame);
            } else if (!should) {
                running = false;
            }
        }

        size();
        draw();
        new ResizeObserver(() => { size(); draw(); }).observe(canvas);
        new IntersectionObserver((entries) => {
            visible = entries[0].isIntersecting;
            updateRunning();
        }).observe(canvas);
        document.addEventListener('visibilitychange', updateRunning);
        $('globeDialog').addEventListener('close', updateRunning);
        $('globeOpen').addEventListener('click', updateRunning);

        loadGeo().then((g) => {
            const visitedCountries = g.countries.filter(isVisited);
            shapes = [
                { fill: 'rgba(125, 211, 252, 0.16)', stroke: 'rgba(125, 211, 252, 0.35)', shapes: prepare(g.countries.filter((f) => !isVisited(f))) },
                { fill: VISITED_FILL, stroke: 'rgba(125, 211, 252, 0.35)', shapes: prepare(visitedCountries) },
                { fill: VISITED_FILL, stroke: 'rgba(4, 18, 31, 0.6)', shapes: prepare(g.states.filter(isVisited)) },
            ];
            draw();
            updateRunning();
        }).catch(() => {});
    }

    let globe = null;
    let selected = null;

    function selectPlace(name) {
        selected = name;
        const place = places.find((p) => p.name === name);
        document.querySelectorAll('#globeChips .chip').forEach((chip) => {
            chip.setAttribute('aria-pressed', String(chip.dataset.place === name));
        });

        const panel = $('globeSelected');
        panel.replaceChildren();
        panel.appendChild(el('strong', null, name));
        const bits = [place.type === 'state' ? 'US state' : 'Country', place.year].filter(Boolean).join(' · ');
        panel.appendChild(el('span', null, bits));
        if (place.note) {
            panel.appendChild(el('br'));
            panel.appendChild(el('span', null, place.note));
        }

        if (globe) {
            globe.controls().autoRotate = false;
            globe.polygonAltitude(globe.polygonAltitude());
            globe.polygonCapColor(globe.polygonCapColor());
            globe.pointOfView({ lat: place.lat, lng: place.lng, altitude: place.type === 'state' ? 1.1 : 1.5 }, reduceMotion ? 0 : 1200);
        }
    }

    // Paints every country and US state border onto one flat image (equirectangular),
    // which the globe wraps around itself. One image is far cheaper than hundreds of 3D shapes.
    function globeTexture(geo) {
        const W = window.innerWidth > 700 ? 4096 : 2048;
        const H = W / 2;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        const px = (lng) => ((lng + 180) / 360) * W;
        const py = (lat) => ((90 - lat) / 180) * H;

        ctx.fillStyle = '#0b1f3f';
        ctx.fillRect(0, 0, W, H);

        // faint graticule every 30 degrees
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.07)';
        ctx.lineWidth = W / 4096;
        ctx.beginPath();
        for (let lng = -180; lng <= 180; lng += 30) { ctx.moveTo(px(lng), 0); ctx.lineTo(px(lng), H); }
        for (let lat = -60; lat <= 60; lat += 30) { ctx.moveTo(0, py(lat)); ctx.lineTo(W, py(lat)); }
        ctx.stroke();

        function trace(feature) {
            const g = feature.geometry;
            if (!g) return;
            const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
            for (const rings of polys) {
                for (const ring of rings) {
                    let prev = ring[0][0];
                    ring.forEach(([lng, lat], i) => {
                        // keep shapes that cross the date line continuous; the copies drawn at +-W cover the wrap
                        while (lng - prev > 180) lng -= 360;
                        while (lng - prev < -180) lng += 360;
                        prev = lng;
                        if (i === 0) ctx.moveTo(px(lng), py(lat));
                        else ctx.lineTo(px(lng), py(lat));
                    });
                    ctx.closePath();
                }
            }
        }

        function paint(features, fill, stroke, width) {
            for (const offset of [-W, 0, W]) {
                ctx.save();
                ctx.translate(offset, 0);
                ctx.beginPath();
                features.forEach(trace);
                if (fill) { ctx.fillStyle = fill; ctx.fill('evenodd'); }
                ctx.strokeStyle = stroke;
                ctx.lineWidth = width;
                ctx.lineJoin = 'round';
                ctx.stroke();
                ctx.restore();
            }
        }

        paint(geo.countries, '#1b385a', 'rgba(125, 211, 252, 0.5)', 1.2 * W / 4096);
        paint(geo.states, null, 'rgba(125, 211, 252, 0.3)', 0.8 * W / 4096);
        return canvas.toDataURL('image/jpeg', 0.9);
    }

    const globeDialog = $('globeDialog');
    const globeStage = $('globeStage');
    const globeLoading = $('globeLoading');
    let textureUrl = null; // the painted map, kept (a couple of MB) so reopening is quicker

    // One resize watcher for the page's lifetime; it sizes whichever globe is showing
    new ResizeObserver(() => {
        if (globe && globeDialog.open) globe.width(globeStage.clientWidth).height(globeStage.clientHeight);
    }).observe(globeStage);

    function showGlobeMessage(text) {
        globeLoading.textContent = text;
        globeStage.replaceChildren(globeLoading);
    }

    async function openGlobe() {
        globeDialog.showModal();
        if (globe) return;
        showGlobeMessage('Loading the globe…');

        try {
            const [geo] = await Promise.all([loadGeo(), loadScript('vendor/globe.gl.min.js')]);
            if (!globeDialog.open || globe) return; // closed while it was loading
            // Only the visited places are 3D shapes; everything else is painted onto the globe's image.
            const visited = geo.countries.concat(geo.states).filter(isVisited);
            const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            textureUrl = textureUrl || globeTexture(geo);

            globe = new Globe(globeStage, { animateIn: !reduceMotion })
                .width(globeStage.clientWidth)
                .height(globeStage.clientHeight)
                .backgroundColor('rgba(0,0,0,0)')
                .globeImageUrl(textureUrl)
                .showAtmosphere(true)
                .atmosphereColor('#7dd3fc')
                .atmosphereAltitude(0.2)
                .polygonsData(visited)
                .polygonsTransitionDuration(reduceMotion ? 0 : 300)
                .polygonCapColor((f) => (f.properties.name === selected ? '#99f6e4' : VISITED_FILL))
                .polygonSideColor(() => 'rgba(45, 212, 191, 0.35)')
                .polygonStrokeColor(() => 'rgba(153, 246, 228, 0.6)')
                .polygonAltitude((f) => (f.properties.name === selected ? 0.05 : 0.02))
                .polygonLabel((f) => `<div class="globe-tooltip"><b>${esc(f.properties.name)}</b><br>Been here</div>`)
                .onPolygonHover((f) => { globeStage.style.cursor = f ? 'pointer' : ''; })
                .onPolygonClick((f) => selectPlace(f.properties.name));

            // Rendering at 3x on a phone costs 9x the pixels for little visible gain
            globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

            const controls = globe.controls();
            controls.autoRotate = !reduceMotion;
            controls.autoRotateSpeed = 0.5;
            controls.addEventListener('start', () => { controls.autoRotate = false; });
            globe.pointOfView({ lat: 34, lng: -98, altitude: 2.3 });
            globeLoading.remove();
        } catch (err) {
            showGlobeMessage("The 3D globe couldn't load in this browser. The places are listed beside it.");
        }
    }

    // Closing frees the 3D globe. Its map image and 3D engine hold a few hundred MB, which
    // would otherwise stay taken for as long as the page is open. Reopening rebuilds it.
    function releaseGlobe() {
        if (!globe) return;
        const renderer = globe.renderer();
        globe.pauseAnimation();
        renderer.dispose();
        renderer.forceContextLoss();
        globe = null;
        showGlobeMessage('Loading the globe…');
    }

    $('globeOpen').addEventListener('click', openGlobe);
    globeDialog.addEventListener('close', releaseGlobe);

    fetch('data/places.json', { cache: 'no-cache' })
        .then((r) => r.json())
        .then(renderPlaces)
        .catch(() => { $('globeMeta').textContent = ''; });

    /* ------------------------------------------------------------------ */
    /* Listening (Last.fm)                                                 */
    /* ------------------------------------------------------------------ */

    const LASTFM_BLANK_ART = '2a96cbd8b46e442fc41c2b86b821562f';

    // Live data and the daily snapshot (data/lastfm.json) share one shape:
    // { recent: {name, artist, art, nowPlaying, playedAt}, topArtists: [{name, plays}],
    //   topTracks: [{name, artist, plays}], stats: {plays, since} }

    function lastfm(method, params) {
        const q = new URLSearchParams({ method, user: LASTFM.user, api_key: LASTFM.apiKey, format: 'json', ...params });
        return fetch('https://ws.audioscrobbler.com/2.0/?' + q).then((r) => r.json()).then((data) => {
            if (data.error) throw new Error(data.message);
            return data;
        });
    }

    const normalize = {
        recent(data) {
            const t = [].concat(data.recenttracks.track || [])[0];
            if (!t) return null;
            return {
                name: t.name,
                artist: t.artist && (t.artist['#text'] || t.artist.name),
                art: (t.image || []).map((i) => i['#text']).filter((u) => u && !u.includes(LASTFM_BLANK_ART)).pop() || null,
                nowPlaying: !!(t['@attr'] && t['@attr'].nowplaying === 'true'),
                playedAt: t.date ? +t.date.uts : null,
            };
        },
        topArtists(data) {
            return [].concat(data.topartists.artist || []).map((a) => ({ name: a.name, plays: +a.playcount }));
        },
        topTracks(data) {
            return [].concat(data.toptracks.track || []).map((t) => ({ name: t.name, artist: t.artist && t.artist.name, plays: +t.playcount }));
        },
        stats(data) {
            return { plays: +data.user.playcount, since: +data.user.registered.unixtime };
        },
    };

    const LIVE_CALLS = {
        recent: ['user.getrecenttracks', { limit: 1 }],
        topArtists: ['user.gettopartists', { period: '1month', limit: 5 }],
        topTracks: ['user.gettoptracks', { period: '1month', limit: 5 }],
        stats: ['user.getinfo', {}],
    };

    function timeAgo(seconds) {
        const diff = Date.now() / 1000 - seconds;
        const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
        for (const [unit, size] of units) {
            const n = Math.floor(diff / size);
            if (n >= 1) return `${n} ${unit}${n > 1 ? 's' : ''} ago`;
        }
        return 'just now';
    }

    function setNowPlaying(status, track, artist, art, live) {
        $('npStatus').textContent = status;
        $('npTrack').textContent = track || '';
        $('npArtist').textContent = artist || '';
        $('npArt').style.backgroundImage = art ? `url("${art.replace(/"/g, '%22')}")` : '';
        $('nowPlaying').classList.toggle('live', !!live);
        $('npEq').hidden = !live || reduceMotion;
    }

    const render = {
        recent(r) {
            if (!r) return setNowPlaying('Nothing played yet', 'Waiting for the first song', '');
            const status = r.nowPlaying ? 'Now playing' : r.playedAt ? 'Last played ' + timeAgo(r.playedAt) : 'Recently played';
            setNowPlaying(status, r.name, r.artist, r.art, r.nowPlaying);
        },
        topArtists(items) {
            renderTopList($('topArtists'), items, 'artists');
        },
        topTracks(items) {
            renderTopList($('topTracks'), items, 'tracks');
        },
        stats(s) {
            $('musicStats').textContent = `${s.plays.toLocaleString()} songs played`;
        },
    };

    function renderTopList(list, items, kind) {
        list.replaceChildren();
        if (!items || !items.length) {
            const message = items ? `Not enough listening this month to rank ${kind} yet.` : `Top ${kind} will show up here when Last.fm is reachable.`;
            list.appendChild(el('li', 'log-hint', message));
            return;
        }
        const max = Math.max(...items.map((i) => i.plays));
        items.forEach((item) => {
            const li = el('li');
            const text = el('span', 'item-text');
            text.appendChild(el('span', 'item-name', item.name));
            if (item.artist) text.appendChild(el('span', 'item-sub', item.artist));
            li.appendChild(text);
            li.appendChild(el('span', 'item-plays', `${item.plays.toLocaleString()} plays`));
            const bar = el('span', 'item-bar');
            const fill = el('b');
            fill.style.width = Math.max(6, (item.plays / max) * 100) + '%';
            bar.appendChild(fill);
            li.appendChild(bar);
            list.appendChild(li);
        });
    }

    // Artists / Tracks switch
    (function () {
        const tabs = [$('tabArtists'), $('tabTracks')];
        function select(tab) {
            tabs.forEach((t) => {
                const on = t === tab;
                t.setAttribute('aria-selected', String(on));
                t.tabIndex = on ? 0 : -1;
                $(t.getAttribute('aria-controls')).hidden = !on;
            });
        }
        tabs.forEach((tab, i) => {
            tab.addEventListener('click', () => select(tab));
            tab.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                const next = tabs[(i + 1) % tabs.length];
                select(next);
                next.focus();
            });
        });
    })();

    async function loadLive(parts) {
        const shown = {};
        await Promise.all(parts.map(async (part) => {
            try {
                const [method, params] = LIVE_CALLS[part];
                render[part](normalize[part](await lastfm(method, params)));
                shown[part] = true;
            } catch (e) { /* keep whatever the snapshot showed */ }
        }));
        return shown;
    }

    async function startListening() {
        const snapshot = await fetch('data/lastfm.json', { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
        if (snapshot) {
            Object.keys(render).forEach((part) => { if (snapshot[part] !== undefined) render[part](snapshot[part]); });
        }

        const live = LASTFM.apiKey ? await loadLive(Object.keys(LIVE_CALLS)) : {};
        if (!snapshot) {
            if (!live.recent) setNowPlaying('Offline', "Couldn't reach Last.fm right now", '');
            if (!live.topArtists) renderTopList($('topArtists'), null, 'artists');
            if (!live.topTracks) renderTopList($('topTracks'), null, 'tracks');
        }

        if (LASTFM.apiKey) {
            setInterval(() => { if (!document.hidden) loadLive(['recent']); }, 60000);
        }
    }

    whenNear($('musicCard'), startListening);

    /* ------------------------------------------------------------------ */
    /* Building with AI: total recorded tokens (data/tokens.json)         */
    /* ------------------------------------------------------------------ */

    function fmtTokens(n) {
        if (n >= 1e6) return String(+(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)) + 'M'; // 1.25M, 2M, 13.4M
        if (n >= 1e3) return Math.round(n / 1e3) + 'k';
        return String(n);
    }

    function renderTokens(data) {
        const series = (data.series || []).filter((s) => Number.isSafeInteger(data.totals?.[s.key]) && data.totals[s.key] > 0);
        const total = series.reduce((sum, s) => sum + data.totals[s.key], 0);
        if (!total) return;
        $('tokenTotal').textContent = fmtTokens(total);
        $('tokenTotal').title = total.toLocaleString() + ' tokens, excluding cached input reads';
        const since = data.since && new Date(data.since + 'T12:00:00');
        $('tokenSince').textContent = since && !Number.isNaN(since.getTime())
            ? `tokens recorded since ${since.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
            : 'tokens recorded';
        $('tokenBreakdown').textContent = series.map((s) => `${s.label}: ${fmtTokens(data.totals[s.key])}`).join(' · ');
        $('tokenBreakdown').title = series.map((s) => `${s.label}: ${data.totals[s.key].toLocaleString()}`).join('; ');
        if (data.updated) {
            const day = new Date(data.updated + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            $('tokenMeta').textContent = `Updated ${day}`;
        }
        $('tokenCard').hidden = false;
    }

    /* ------------------------------------------------------------------ */
    /* GitHub: contributions in the past year (data/github.json)          */
    /* ------------------------------------------------------------------ */

    function renderContributions(data) {
        const total = data.total;
        if (!total) return;
        $('ghTotal').textContent = total.toLocaleString();
        $('ghCard').hidden = false;
    }

    whenNear($('ghCard').closest('.log-grid'), () => {
        fetch('data/github.json', { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => { if (data) renderContributions(data); })
            .catch(() => {});
    });

    whenNear($('tokenCard').closest('.log-grid'), () => {
        fetch('data/tokens.json', { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => { if (data) renderTokens(data); })
            .catch(() => {});
    });
})();
