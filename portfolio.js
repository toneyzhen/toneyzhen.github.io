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
    for (const dialog of document.querySelectorAll('.viewer')) {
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
    function read(url, title) {
        reader.querySelector('strong').textContent = title;
        reader.querySelector('a').href = url.href;
        reader.querySelector('iframe')?.remove();
        const frame = document.createElement('iframe');
        frame.title = title;
        frame.src = url.href;
        frame.onload = () => {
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
    }
    reader.onclose = () => reader.querySelector('iframe')?.remove();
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
            reader.close();
            const demo = get(url.hash.slice(1))?.querySelector('[data-demo]');
            demo?.scrollIntoView({block:'center'});
        }
    }
    document.addEventListener('click', route);
})();
