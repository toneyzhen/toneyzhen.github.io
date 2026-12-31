// A 64 → 40 → 10 network. All inference stays on this device.
(() => {
    const $ = id => document.getElementById(id);
    const pad = $('pad');
    const ctx = pad.getContext('2d', {willReadFrequently:true});
    const tiny = document.createElement('canvas');
    tiny.width = tiny.height = 8;
    const down = tiny.getContext('2d', {willReadFrequently:true});
    const pixels = $('pixels'), hidden = $('hiddenUnits'), scores = $('scores');
    let model, pointer;
    function cells(parent, count) {
        for (let k=0; k<count; k++) parent.append(document.createElement('i'));
    }
    cells(pixels,64);
    cells(hidden,40);
    for(let k=0;k<10;k++) {
        const row = document.createElement('div');
        row.innerHTML = '<span>'+ k +'</span><span class="meter"><i></i></span><span>—</span>';
        scores.append(row);
    }
    function layer(x, params) {
        return params.b.map((bias,j) => x.reduce((sum,v,i) => sum + v*params.w[i][j], bias));
    }
    function tint(parent, x) {
        const peak = Math.max(1,...x);
        [...parent.children].forEach((node,i) => {
            node.style.opacity = .09 + .91*x[i]/peak;
            node.title = 'Unit ' + (i+1) + ' · ' + x[i].toFixed(3);
        });
    }
    function predict(x) {
        const active = x.some(v=>v>0);
        const h = active ? layer(x,model.layers[0]).map(v=>Math.max(0,v)) : Array(40).fill(0);
        const z = layer(h,model.layers[1]);
        const exp = z.map(v=>Math.exp(v-Math.max(...z)));
        const total = exp.reduce((a,b)=>a+b);
        const winner = z.indexOf(Math.max(...z));
        tint(pixels,x);
        tint(hidden,h);
        [...scores.children].forEach((row,i) => {
            const pct = active ? 100*exp[i]/total : 0;
            row.querySelector('i').style.width = pct+'%';
            row.lastChild.textContent = active ? pct.toFixed(1)+'%' : '—';
            row.classList.toggle('winner',active && i===winner);
        });
        $('prediction').textContent = active ? 'Prediction · '+winner : 'Draw a digit';
    }

    // Center the ink and scale it to the proportions of the training examples.
    function recognize() {
        const n = pad.width;
        const rgba = ctx.getImageData(0,0,n,n).data;
        let left=n,top=n,right=0,bottom=0;
        for(let i=3;i<rgba.length;i+=4) {
            if(!rgba[i]) continue;
            const x=(i>>2)%n, y=Math.floor((i>>2)/n);
            left=Math.min(left,x); right=Math.max(right,x);
            top=Math.min(top,y); bottom=Math.max(bottom,y);
        }
        if(right<left) return predict(Array(64).fill(0));
        const w=right-left+1, h=bottom-top+1;
        const width=Math.min(6.4,8*w/h);
        down.clearRect(0,0,8,8);
        down.imageSmoothingQuality='high';
        down.drawImage(pad,left,top,w,h,(8-width)/2,0,width,8);
        const scaled=down.getImageData(0,0,8,8).data;
        predict(Array.from({length:64},(_,i)=>scaled[4*i+3]/255));
    }
    function point(e) {
        const r=pad.getBoundingClientRect();
        return [(e.clientX-r.left)*pad.width/r.width,(e.clientY-r.top)*pad.height/r.height];
    }
    function clear() {
        ctx.clearRect(0,0,pad.width,pad.height);
        predict(Array(64).fill(0));
    }
    function enable(data) {
        model=data;
        $('accuracy').textContent = model.correct+' of '+model.total+' held-out examples classified correctly.';
        $('clear').onclick=clear;
        const examples=$('examples');
        model.samples.forEach((sample,i)=>{
            const btn=document.createElement('button');
            btn.textContent=i;
            btn.onclick=()=>{
                clear();
                sample.forEach((v,j)=>{
                    ctx.fillStyle='rgba(181, 228, 234,'+v+')';
                    ctx.fillRect(j%8*32,Math.floor(j/8)*32,32,32);
                });
                predict(sample);
                pad.dataset.example='true';
            };
            examples.append(btn);
        });
        ctx.lineWidth=25;ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle='#c1e9ed';
        pad.onpointerdown=e=>{
            if(pointer!==undefined) return;
            if(pad.dataset.example) {clear();delete pad.dataset.example;}
            pointer=e.pointerId;
            pad.setPointerCapture(pointer);
            ctx.beginPath();ctx.moveTo(...point(e));ctx.lineTo(...point(e));ctx.stroke();
        };
        pad.onpointermove=e=>{
            if(e.pointerId!==pointer) return;
            ctx.lineTo(...point(e));ctx.stroke();recognize();
        };
        pad.onlostpointercapture=()=>{pointer=undefined;recognize();};
        clear();
    }
    fetch('data/digits.json').then(r=>r.json()).then(enable).catch(()=>{
        $('prediction').textContent='Model unavailable. Reload to try again.';
    });
})();
