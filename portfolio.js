(() => {
    const get = id => document.getElementById(id);
    const reader = get('reader');
    const pages = {
        'rf.html': 'RF troubleshooting', 'vlm.html': 'Model memory',
        'fabflix.html': 'FabFlix MovieMart',
        'digits.html': 'Draw a digit'
    };
    const home = new URL('./', location.href);
    function show(dialog) {
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }
    for (const dialog of document.querySelectorAll('.viewer, #explorer')) {
        dialog.addEventListener('click', e => {
            if (e.target !== dialog) return;
            const r = dialog.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
        });
    }
    document.querySelectorAll('[data-view]').forEach(button => {
        button.onclick = () => show(get(button.dataset.view));
    });

    // Keep real links for sharing, opening a tab and standalone navigation.
    // One same-address history entry for the reader. Moving between studies
    // replaces its contents, and Back returns to the original card.
    let opener;
    function read(url, title, restoring = false) {
        if (!reader.open) {
            opener = document.activeElement;
            if (!restoring) history.pushState({reader: url.pathname + url.hash}, '');
        } else {
            history.replaceState({reader: url.pathname + url.hash}, '');
        }
        reader.querySelector('strong').textContent = title;
        reader.querySelector('a').href = url.href;
        reader.querySelector('iframe')?.remove();
        const frame = document.createElement('iframe');
        reader.setAttribute('aria-busy', 'true');
        frame.title = title;
        frame.src = url.href;
        frame.onload = () => {
            reader.removeAttribute('aria-busy');
            const doc = frame.contentDocument;
            if (!doc) return;
            doc.querySelector('header')?.remove();
            doc.addEventListener('click', route);
            doc.addEventListener('keydown', e => {
                if (e.key === 'Escape' && !doc.querySelector('dialog[open]')) reader.close();
            });
            doc.getElementById(url.hash.slice(1))?.scrollIntoView({behavior:'instant'});
        };
        reader.append(frame);
        show(reader);
        reader.querySelector('button').focus({preventScroll:true});
    }
    function restore() {
        if (history.state?.reader) {
            const url = new URL(history.state.reader, home);
            const title = pages[url.pathname.slice(home.pathname.length)];
            if (title && url.origin === home.origin) read(url, title, true);
        } else if (reader.open) reader.close();
    }
    window.addEventListener('popstate', restore);
    let returnTo;
    reader.onclose = () => {
        if (reader.open) return; // A rapid reopen can precede the queued close event.
        reader.querySelector('iframe')?.remove();
        opener?.focus({preventScroll: true});
        if (history.state?.reader) {
            if (returnTo) window.addEventListener('popstate', returnTo, {once: true});
            history.back();
        } else returnTo?.();
        returnTo = null;
    };
    restore(); // a reload keeps the history entry, so keep its case study open too
    function activateDemo(hash) {
        const index = hash === '#project-vlm' ? 0 : 1;
        const box = get(hash.slice(1))?.querySelector('[data-demo]');
        if (!box) return;
        if (box.hidden) box.previousElementSibling.click();
        function select() {
            const tab = box.querySelector('.demo-tabs')?.children[index];
            if (!tab) return;
            box.dispatchEvent(new Event('demoactivate', {bubbles:true}));
            tab.click();
            tab.focus({preventScroll: true});
            box.scrollIntoView({block:'start', behavior:'instant'});
        }
        if (box.classList.contains('is-demo')) select();
        else box.addEventListener('demoready', select, {once: true});
    }
    // A standalone case study can return to its demo in the same tab.
    try {
        const intent = sessionStorage.getItem('returnDemo');
        sessionStorage.removeItem('returnDemo');
        if (intent && intent === location.hash) {
            activateDemo(intent);
        }
    } catch { /* storage is optional */ }
    function route(e) {
        const link = e.target.closest('a');
        if (!link || !link.href || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || link.target || link.hasAttribute('download')) return;
        const url = new URL(link.href);
        const embedded = link.ownerDocument !== document;
        if (!url.href.startsWith(home.href) || url.pathname.endsWith('.py')) {
            if (embedded) link.target = '_blank';
            return;
        }
        const key = url.pathname.slice(home.pathname.length);
        if (embedded && link.getAttribute('href').startsWith('#')) return;
        if (Object.hasOwn(pages, key)) {
            e.preventDefault();
            read(url, pages[key]);
        } else if (embedded && !key) {
            e.preventDefault();
            returnTo = () => requestAnimationFrame(() => activateDemo(url.hash));
            reader.close();
        }
    }
    document.addEventListener('click', route);
})();
