const get = id => document.getElementById(id);

// Keep the shareable cabin page and the homepage on the same markup.
const standalone = get('standaloneCabin');
if (standalone) {
    const response = await fetch('./index.html');
    if (!response.ok) throw new Error('Unable to load cabin');
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    standalone.replaceChildren(template.content.querySelector('.lodge'));
    // The shared cabin sits below an h1 here and below an h2 on the homepage.
    standalone.querySelectorAll('h3').forEach(heading => heading.setAttribute('aria-level', '2'));
    import('./expedition.js?v=23');
}

const board = document.querySelector('.chess');
const answer = document.getElementById('answer');
function position(queen) {
    board.replaceChildren();
    for (let row = 8; row >= 1; row--) {
        for (const file of 'abcdefgh') {
            const square = document.createElement('span');
            const id = file + row;
            if ((row + file.charCodeAt(0)) % 2 === 0) square.className = 'dark';
            square.textContent = id === 'f6' ? '♔' : id === queen ? '♕' : id === 'h8' ? '♚' : '';
            square.title = id;
            square.setAttribute('aria-hidden', 'true');
            if (file === 'a') square.dataset.rank = row;
            if (row === 1) square.dataset.file = file;
            board.append(square);
        }
    }
    board.setAttribute('aria-label', 'White king f6, white queen ' + queen + ', black king h8');
}
position('g6');
document.querySelectorAll('.moves button').forEach(button => {
    button.onclick = () => {
        const move = button.textContent;
        const mate = move === 'g7';
        position(move);
        answer.textContent = mate ? 'Mate! The king on f6 protects the queen.' :
            'Check! The king can escape to ' + (move === 'h6' ? 'g8' : 'h7') + '. Try again.';
    };
});

// Each hit region uses percentages of the 1000 x 580 cabin illustration.
const objects = {
    books: ['Bookshelf', 'Browse my bookshelf', 'bookshelf', [4,19,27,53]],
    goals: ['2027 goals', 'See my goals board', 'goals', [74,18,96,51]],
    music: ['Record player', 'See my music', 'musicCard', [4,54,25,70]],
    laptop: ['Laptop', 'Explore ToneyHQ', 'laptop', [30,43,50,64]],
    globe: ['Travel globe', 'Spin the globe', 'globeCard', [54,37,68,63]],
    chess: ['Chessboard', 'Solve the puzzle', 'puzzle', [33,76,52,95]],
    pip: ['Pip', 'Meet Pip', 'pip', [53,72,69,94]]
};
const cabinLinks = Object.fromEntries(Object.entries(objects).map(([key, item]) => ['#' + item[2], key]));
const room = get('roomInfo');
const strip = get('roomTabs');
let selected;
function choose(key) {
    selected = key;
    const id = key ? objects[key][2] : 'welcome';
    room.setAttribute('aria-label', key ? objects[key][0] : 'Inside my cabin');
    for (const panel of room.children) panel.hidden = panel.id !== id;
    room.scrollTop = 0;
    document.querySelectorAll('[data-object]').forEach(b => b.setAttribute('aria-pressed', b.dataset.object === key));
    const tab = strip.querySelector('[aria-pressed=true]');
    if (tab && strip.clientWidth && (tab.offsetLeft < strip.scrollLeft || tab.offsetLeft + tab.offsetWidth > strip.scrollLeft + strip.clientWidth)) {
        strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
    }
}
for (const [key, [title, hint, id, [l,t,r,b]]] of Object.entries(objects)) {
    const spot = document.createElement('button');
    spot.dataset.object = key;
    spot.setAttribute('aria-label', title);
    spot.setAttribute('aria-controls', id);
    const tab = spot.cloneNode();
    tab.textContent = title;
    strip.append(tab);
    Object.assign(spot.style, {left:l+'%',top:t+'%',width:(r-l)+'%',height:(b-t)+'%'});
    spot.dataset.hint = hint;
    spot.onclick = tab.onclick = () => choose(selected === key && get('bookDetail').hidden ? null : key);
    get('spots').append(spot);
}
choose(cabinLinks[location.hash]);
function revealRoom(behavior) {
    room.tabIndex = -1;
    room.focus({preventScroll:true});
    const lodge = room.closest('.lodge');
    const target = lodge.offsetHeight + 80 > innerHeight ? room : lodge;
    target.scrollIntoView({block:'center', behavior});
}
if (selected) {
    revealRoom('instant');
}

// Palette shortcuts should reveal the same panel as the corresponding object.
document.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || !cabinLinks[link.hash] || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    choose(cabinLinks[link.hash]);
    revealRoom('auto');
}, true);
