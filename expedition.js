// Expedition Log: bookshelf (Goodreads), globe of places visited, and Spotify listening.

(function () {
    'use strict';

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
                s.onerror = () => {
                    delete scripts[src]; // so the next try downloads it again
                    reject(new Error('Could not load ' + src));
                };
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

    // Load hidden cabin panels only when a visitor opens them.
    function whenShown(element, callback) {
        if (!element) return;
        if (!('IntersectionObserver' in window)) return callback();
        const io = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) {
                io.disconnect();
                callback();
            }
        });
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
        const picker = $('bookPicker');
        picker.hidden = false;
        picker.onchange = () => {
            if (!picker.value) return;
            openBook(Number(picker.value));
            picker.value = '';
        };
        books.forEach((book, i) => {
            picker.add(new Option(book.title + ' by ' + book.author, String(i)));
            const spine = el('button', 'shelf-book' + (book.reading ? ' reading' : ''));
            spine.type = 'button';
            spine.style.setProperty('--spine', spineColor(book));
            spine.style.height = 70 + (hash(book.title) % 22) + '%'; // books scale with the shelf's height
            spine.style.width = Math.max(24, Math.min(40, Math.round((book.pages || 320) / 12))) + 'px';
            spine.setAttribute('aria-label', `${book.title} by ${book.author}${book.reading ? ' (reading now)' : ''}`);
            spine.title = book.title;
            const hint = $('shelfHint');
            const initial = hint.textContent;
            spine.onfocus = spine.onmouseenter = () => { hint.textContent = book.title; };
            spine.onblur = spine.onmouseleave = () => { hint.textContent = initial; };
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
        $('bookshelf').hidden = true;
        $('bookDetail').hidden = false;
        $('roomInfo').scrollTop = 0;
        $('backToShelf').focus({preventScroll:true});
        void book3d.offsetWidth;
        book3d.style.transition = '';
        rotY = 25;
        requestAnimationFrame(setBookTransform);
    }

    function showBook(i) {
        if (i < 0 || i >= books.length) return;
        bookIndex = i;
        fillBook(books[i]);
        // A disabled button drops the focus, and the arrow and Escape keys with it
        if (document.activeElement.disabled) $(i ? 'bookPrev' : 'bookNext').focus();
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
    $('backToShelf').onclick = () => {
        $('bookDetail').hidden = true;
        $('bookshelf').hidden = false;
        $('roomInfo').scrollTop = 0;
        $('shelf').querySelectorAll('button')[bookIndex]?.focus({preventScroll:true});
    };
    $('bookDetail').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') $('backToShelf').click();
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

    whenShown($('bookshelf'), () => fetch('data/books.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then(renderShelf)
        .catch(() => renderShelf({})));

    /* ------------------------------------------------------------------ */
    /* Globe                                                               */
    /* ------------------------------------------------------------------ */

    const VISITED_FILL = 'rgba(83, 165, 174, 0.85)';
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
            geoPromise.catch(() => { geoPromise = null; }); // so the next try downloads it again
        }
        return geoPromise;
    }

    function isVisited(f) {
        return places.some((p) => p.name === f.properties.name && (p.type === 'state') === (f.kind === 'state'));
    }

    function renderPlaces(data) {
        places = data.places || [];
        const picker = $('placePicker');
        picker.disabled = !places.length;
        for (const place of places) picker.add(new Option(place.name, place.name));
        $('resetGlobe').onclick = () => {
            picker.value = '';
            picker.dispatchEvent(new Event('change'));
        };
        picker.onchange = () => {
            if (picker.value) return selectPlace(picker.value);
            selected = null;
            $('globeSelected').textContent = 'Drag to spin or choose a place above.';
            if (globe) {
                globe.polygonAltitude(globe.polygonAltitude());
                globe.polygonCapColor(globe.polygonCapColor());
                globe.pointOfView({lat:34,lng:-98,altitude:1.65}, reduceMotion ? 0 : 600);
                globe.controls().autoRotate = !reduceMotion;
            }
        };
        const states = places.filter((p) => p.type === 'state');
        const countries = places.filter((p) => p.type === 'country');
        const countryCount = countries.length + (states.length ? 1 : 0);
        $('globePanelMeta').textContent = `${states.length} states · ${countryCount} countries`;
    }

    let globe = null;
    let selected = null;

    function selectPlace(name) {
        const place = places.find(p => p.name === name);
        if (!place) return;
        selected = name;
        $('placePicker').value = name;
        const panel = $('globeSelected');
        panel.replaceChildren();

        const bits = [place.type === 'state' ? 'US state' : 'Country', place.year].filter(Boolean).join(' · ');
        panel.appendChild(el('span', null, [name, place.note || bits].join(' · ')));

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
        const W = window.innerWidth > 700 ? 3072 : 2048; // memory grows with the square of this
        const H = W / 2;
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d');
        const px = (lng) => ((lng + 180) / 360) * W;
        const py = (lat) => ((90 - lat) / 180) * H;

        ctx.fillStyle = '#0c3344';
        ctx.fillRect(0, 0, W, H);

        // faint graticule every 30 degrees
        ctx.strokeStyle = 'rgba(143, 209, 234, 0.07)';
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

        paint(geo.countries, '#1b475a', 'rgba(143, 209, 234, 0.5)', 1.2 * W / 4096);
        paint(geo.states, null, 'rgba(143, 209, 234, 0.3)', 0.8 * W / 4096);
        const url = canvas.toDataURL('image/jpeg', 0.9);
        canvas.width = 0; // frees the drawing's memory now instead of whenever the browser gets to it
        return url;
    }

    const globeCard = $('globeCard');
    const globeStage = $('globeStage');
    const globeLoading = $('globeLoading');
    globeStage.addEventListener('keydown', event => {
        if (!places.length || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        const step = event.key === 'ArrowRight' ? 1 : -1;
        const current = places.findIndex(place => place.name === selected);
        const start = current < 0 && step < 0 ? 0 : current;
        selectPlace(places[(start + step + places.length) % places.length].name);
    });
    let textureUrl = null; // the painted map, kept (a couple of MB) so reopening is quicker

    // One resize watcher for the page's lifetime; it sizes whichever globe is showing
    new ResizeObserver(() => {
        if (globe && !globeCard.hidden) globe.width(globeStage.clientWidth).height(globeStage.clientHeight);
    }).observe(globeStage);

    function showGlobeMessage(text) {
        globeLoading.textContent = text;
        globeStage.replaceChildren(globeLoading);
    }

    let placesPromise = null;
    function loadPlaces() {
        if (!placesPromise) {
            placesPromise = fetch('data/places.json', { cache: 'no-cache' })
                .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
                .then(renderPlaces)
                .catch(() => {
                    placesPromise = null; // so reopening the globe tries again
                    $('globePanelMeta').textContent = 'Places unavailable';
                });
        }
        return placesPromise;
    }

    let globeVisible = false;
    async function openGlobe() {
        if (globe) return;
        showGlobeMessage('Loading the globe…');

        try {
            const [, geo] = await Promise.all([loadPlaces(), loadGeo(), loadScript('vendor/globe.gl.min.js')]);
            if (!globeVisible || globeCard.hidden || globe) return; // closed while it was loading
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
                .atmosphereColor('#8fd1ea')
                .atmosphereAltitude(0.2)
                .polygonsData(visited)
                .polygonsTransitionDuration(reduceMotion ? 0 : 300)
                .polygonCapColor((f) => (f.properties.name === selected ? '#aedce1' : VISITED_FILL))
                .polygonSideColor(() => 'rgba(83, 165, 174, 0.35)')
                .polygonStrokeColor(() => 'rgba(174, 220, 225, 0.6)')
                .polygonAltitude((f) => (f.properties.name === selected ? 0.05 : 0.02))
                .polygonLabel((f) => `<div class="globe-tooltip"><b>${esc(f.properties.name)}</b><br>Been here</div>`)
                .onPolygonHover((f) => { globeStage.style.cursor = f ? 'pointer' : ''; })
                .onPolygonClick((f) => selectPlace(f.properties.name));

            // Rendering at 3x on a phone costs 9x the pixels for little visible gain
            globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

            const controls = globe.controls();
            controls.enableZoom = false;
            controls.autoRotate = !reduceMotion;
            controls.autoRotateSpeed = 0.5;
            controls.addEventListener('start', () => { controls.autoRotate = false; });
            globe.pointOfView({ lat: 34, lng: -98, altitude: 1.65 });
            globeLoading.remove();
            if (selected) selectPlace(selected);
        } catch (err) {
            showGlobeMessage("The 3D globe couldn't load in this browser. Use the place list below.");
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

    // Only run WebGL while the travel panel is visible.
    new IntersectionObserver(([entry]) => {
        globeVisible = entry.isIntersecting;
        if (globeVisible) openGlobe();
        else releaseGlobe();
    }).observe(globeCard);

    /* ------------------------------------------------------------------ */
    /* Listening: daily Spotify snapshot (data/spotify.json)               */
    /* ------------------------------------------------------------------ */

    // { recent: {name, artist, art, playedAt}, topArtists: [{name}], topTracks: [{name, artist}] }

    function timeAgo(seconds) {
        const diff = Date.now() / 1000 - seconds;
        const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
        for (const [unit, size] of units) {
            const n = Math.floor(diff / size);
            if (n >= 1) return `${n} ${unit}${n > 1 ? 's' : ''} ago`;
        }
        return 'just now';
    }

    function setNowPlaying(status, track, artist, art) {
        $('npStatus').textContent = status;
        $('npTrack').textContent = track || '';
        $('npArtist').textContent = artist || '';
        const cover = $('npArt');
        cover.classList.add('missing');
        cover.style.backgroundImage = '';
        if (art && !navigator.connection?.saveData) {
            const image = new Image();
            image.onload = () => {
                cover.style.backgroundImage = 'url(' + JSON.stringify(image.src) + ')';
                cover.classList.remove('missing');
            };
            image.src = art;
        }
    }

    function renderTopList(list, items, kind) {
        list.replaceChildren();
        if (!items || !items.length) {
            const message = items ? `Not enough listening this month to rank ${kind} yet.` : `Top ${kind} will show up here once Spotify syncs.`;
            list.appendChild(el('li', 'log-hint', message));
            return;
        }
        items.forEach((item) => {
            const li = el('li');
            const text = el('span', 'item-text');
            text.appendChild(el('span', 'item-name', item.name));
            if (item.artist) text.appendChild(el('span', 'item-sub', item.artist));
            li.appendChild(text);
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

    function renderListening(data) {
        const r = data && data.recent;
        if (r) setNowPlaying('Last played ' + timeAgo(r.playedAt), r.name, r.artist, r.art);
        else if (data) setNowPlaying('Nothing played yet', 'Waiting for the first song', '');
        else setNowPlaying('Offline', "Couldn't load listening right now", '');
        renderTopList($('topArtists'), data && data.topArtists, 'artists');
        renderTopList($('topTracks'), data && data.topTracks, 'tracks');
    }

    // Only fetch Spotify and its remote album artwork once the record player opens.
    whenShown($('musicCard'), () => fetch('data/spotify.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then(renderListening));

    /* ------------------------------------------------------------------ */
    /* Building with AI: past 30 days of tokens (data/tokens.json)         */
    /* ------------------------------------------------------------------ */

    function fmtTokens(n) {
        if (n >= 1e6) return String(+(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)) + 'M'; // 1.25M, 2M, 13.4M
        if (n >= 1e3) return Math.round(n / 1e3) + 'k';
        return String(n);
    }

    function renderTokens(data) {
        const totals = data.past_month?.totals;
        const series = (data.series || []).filter((s) => Number.isSafeInteger(totals?.[s.key]) && totals[s.key] >= 0);
        if (!series.length) return;
        const total = series.reduce((sum, s) => sum + totals[s.key], 0);
        $('tokenTotal').textContent = fmtTokens(total);
        $('tokenTotal').title = total.toLocaleString() + ' tokens in the past 30 days, excluding cached input reads';
        $('tokenBreakdown').textContent = series.map((s) => `${s.label}: ${fmtTokens(totals[s.key])}`).join(' · ');
        $('tokenBreakdown').title = series.map((s) => `${s.label}: ${totals[s.key].toLocaleString()}`).join('; ');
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

    // Each card stays hidden if its data can't be loaded
    if (!$('ghCard')) return;
    [['github', renderContributions], ['tokens', renderTokens]].forEach(([name, render]) => {
        fetch(`data/${name}.json`, { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
            .then(render)
            .catch(() => {});
    });
})();
