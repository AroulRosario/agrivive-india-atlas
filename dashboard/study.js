(() => {
  const el = id => document.getElementById(id);
  const storageKey = 'agrivive-plant-study-v1';
  const groups = ['Control','Light','Sound','Light + sound'];
  const palette = ['#c4cde3','#b9ec75','#63d9c9','#ffc481'];
  const fields = ['height','leaves','ppfd','lightHours','frequency','soundMinutes','spl','moisture','temperature'];
  const units = {height:'cm',leaves:'leaves',ppfd:'µmol/m²/s',lightHours:'h/day',dli:'mol/m²/day',frequency:'Hz',soundMinutes:'min',spl:'dB SPL',moisture:'% VWC',temperature:'°C'};
  const headings = ['plant','group','day',...fields,'dli'];
  const format = n => new Intl.NumberFormat('en',{maximumSignificantDigits:4}).format(n);
  const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
  let readings = [], spectra = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) readings = saved.filter(row => row && typeof row.plant === 'string' && groups.includes(row.group) && Number.isInteger(row.day));
  } catch { el('log-status').textContent = 'Saved observations could not be loaded.'; }

  function save(next) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { el('log-status').textContent = 'Browser storage is unavailable. Observation was not saved.'; return false; }
    readings = next;
    refresh();
    return true;
  }

  function seriesFor(metric) {
    return groups.map((name,index) => {
      const bins = new Map();
      for (const row of readings) {
        if (row.group !== name || !Number.isFinite(row[metric])) continue;
        if (!bins.has(row.day)) bins.set(row.day,[]);
        bins.get(row.day).push(row[metric]);
      }
      const points = [...bins].sort(([a],[b])=>a-b).map(([x,values]) => {
        const y = mean(values);
        const sd = values.length > 1 ? Math.sqrt(values.reduce((s,v)=>s+(v-y)**2,0)/(values.length-1)) : 0;
        return {x,y,sd,n:values.length};
      });
      return {name,points,color:palette[index]};
    }).filter(s=>s.points.length);
  }

  function draw(id, legendId, series, xLabel, yLabel, empty, isSpectrum = false) {
    const host = el(id), legend = el(legendId);
    host.replaceChildren(); legend.replaceChildren();
    const points = series.flatMap(s=>s.points);
    if (!points.length) { host.textContent = empty; return; }
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    for (const p of points) {
      xmin=Math.min(xmin,p.x); xmax=Math.max(xmax,p.x);
      ymin=Math.min(ymin,p.y-(p.sd||0)); ymax=Math.max(ymax,p.y+(p.sd||0));
    }
    if (xmax === xmin) { xmin -= .5; xmax += .5; }
    const ypad = (ymax-ymin)*.08 || Math.max(Math.abs(ymin)*.1,1);
    ymin-=ypad; ymax+=ypad;
    const left=79,right=650,top=21,bottom=230, w=670,h=286;
    const tx=x=>left+(x-xmin)/(xmax-xmin)*(right-left);
    const ty=y=>bottom-(y-ymin)/(ymax-ymin)*(bottom-top);
    const ns='http://www.w3.org/2000/svg';
    function node(tag,attrs,text) {
      const v=document.createElementNS(ns,tag);
      for(const [k,a] of Object.entries(attrs)) v.setAttribute(k,a);
      if(text!==undefined)v.textContent=text;
      return v;
    }
    const svg=node('svg',{viewBox:`0 0 ${w} ${h}`,role:'img','aria-label':`${yLabel} by ${xLabel}`});
    const line=(x1,y1,x2,y2,stroke,opacity=1)=>node('line',{x1,y1,x2,y2,stroke,opacity});
    const label=(x,y,text,anchor='middle',color='#b0cbbb')=>node('text',{x,y,'text-anchor':anchor,fill:color,'font-size':12,'font-family':'system-ui'},text);
    for(let i=0;i<=4;i++) {
      const x=left+(right-left)*i/4,y=bottom-(bottom-top)*i/4;
      svg.append(line(x,top,x,bottom,'#315346'),line(left,y,right,y,'#315346'));
      svg.append(label(x,bottom+20,format(xmin+(xmax-xmin)*i/4)),label(left-8,y+4,format(ymin+(ymax-ymin)*i/4),'end'));
    }
    const ylabel=label(13,(top+bottom)/2,yLabel);
    ylabel.setAttribute('transform',`rotate(-90 13 ${(top+bottom)/2})`);
    svg.append(ylabel,label((left+right)/2,h-9,xLabel));
    if(isSpectrum && xmin<=1046 && xmax>=1046){
      const x=tx(1046), marker=line(x,top,x,bottom,'#9fb8a7',.75);
      marker.setAttribute('stroke-dasharray','4 4');
      svg.append(marker,label(x+6,top+14,'1046 reference',x>right-104?'end':'start'));
    }
    for(const s of series){
      svg.append(node('polyline',{points:s.points.map(p=>`${tx(p.x).toFixed(2)},${ty(p.y).toFixed(2)}`).join(' '),stroke:s.color,'stroke-width':isSpectrum?1.8:2.4,fill:'none'}));
      if(!isSpectrum) for(const p of s.points){
        const x=tx(p.x),y=ty(p.y);
        if(p.sd) svg.append(line(x,ty(p.y+p.sd),x,ty(p.y-p.sd),s.color),line(x-4,ty(p.y+p.sd),x+4,ty(p.y+p.sd),s.color),line(x-4,ty(p.y-p.sd),x+4,ty(p.y-p.sd),s.color));
        const dot=node('circle',{cx:x,cy:y,r:4,fill:s.color,stroke:'#0a1e16'});
        dot.append(node('title',{},`${s.name} · Day ${p.x} · ${format(p.y)} ${yLabel} · n=${p.n}`));
        svg.append(dot);
      }
      const key=document.createElement('span'), chip=document.createElement('i');
      chip.style.backgroundColor=s.color;
      key.append(chip,document.createTextNode(s.name)); legend.append(key);
    }
    host.append(svg);
  }

  function refreshCharts(){
    const a=el('growth-metric').value,b=el('exposure-metric').value;
    draw('growth-chart','growth-legend',seriesFor(a),'Study day',units[a],'Log a height or leaf count to plot growth.');
    draw('exposure-chart','exposure-legend',seriesFor(b),'Study day',units[b],'Log a reading for the selected metric.');
  }
  function refresh(){
    el('k-rows').textContent=readings.length;
    el('k-plants').textContent=new Set(readings.map(r=>r.plant)).size;
    const heights=readings.filter(r=>Number.isFinite(r.height));
    const day=heights.reduce((latest,r)=>Math.max(latest,r.day),-1);
    el('k-height-day').textContent=day<0?'Latest mean height':`Mean height · Day ${day}`;
    el('k-height').textContent=day<0?'—':format(mean(heights.filter(r=>r.day===day).map(r=>r.height)))+' cm';
    const table=el('study-table');
    table.replaceChildren();
    for(const row of [...readings].sort((a,b)=>b.day-a.day||a.plant.localeCompare(b.plant))){
      const tr=document.createElement('tr');
      for(const key of headings.slice(0,-1)){
        const td=document.createElement('td');
        td.textContent=row[key]??'—'; tr.append(td);
      }
      const cell=document.createElement('td'), button=document.createElement('button');
      button.type='button';button.textContent='Delete';
      button.setAttribute('aria-label',`Delete ${row.plant} day ${row.day}`);
      button.onclick=()=>{if(window.confirm(`Delete ${row.plant}, day ${row.day}?`)&&save(readings.filter(r=>r!==row)))el('log-status').textContent='Observation deleted.';};
      cell.append(button);tr.append(cell);table.append(tr);
    }
    el('export-log').disabled=!readings.length;
    refreshCharts();
  }

  el('record-form').onsubmit = event => {
    event.preventDefault();
    const form=event.currentTarget, data=new FormData(form), plant=data.get('plant').trim(), group=data.get('group'), day=Number(data.get('day'));
    if(!plant) { el('log-status').textContent='Enter a plant ID.'; return; }
    if(readings.some(r=>r.plant===plant && r.group!==group)){
      el('log-status').textContent='This plant ID already belongs to another group.';return;
    }
    const sample={plant,group,day};
    for(const key of fields){
      const raw=data.get(key);
      if(raw!=='' && Number.isFinite(Number(raw)))sample[key]=Number(raw);
    }
    const previous=readings.find(r=>r.plant===plant && r.day===day);
    if(!fields.some(key=>sample[key]!==undefined)){el('log-status').textContent='Enter at least one measurement.'; return;}
    const row={...previous,...sample};
    if(row.ppfd!==undefined&&row.lightHours!==undefined)row.dli=row.ppfd*row.lightHours*.0036;
    if(save([...readings.filter(r=>r.plant!==plant||r.day!==day),row])){
      el('log-status').textContent=`${plant} · Day ${day} saved.`;
      for(const field of fields)form.elements[field].value='';
    }
  };
  el('export-log').onclick=()=>{
    const quote=value=>{
      if(value===undefined)return '';
      const safe=typeof value==='string'&&/^[=+@-]/.test(value)?"'"+value:String(value);
      return '"'+safe.replaceAll('"','""')+'"';
    };
    const csv=[headings.join(','),...readings.map(row=>headings.map(h=>quote(row[h])).join(','))].join('\r\n');
    const a=document.createElement('a'), url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    a.href=url;a.download='agrivive-plant-observations.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  el('growth-metric').onchange=el('exposure-metric').onchange=refreshCharts;

  function parseSpectrum(text) {
    const lines=text.trim().split(/\r?\n/).filter(l=>l.trim()&&!l.trimStart().startsWith('#'));
    const points=[];
    for (const [index,line] of lines.entries()) {
      const parts=line.split(/[,;\t]/).map(x=>x.trim().replace(/^"|"$/g,''));
      const [x,y]=parts.map(Number);
      if(parts.length===2 && parts.every(Boolean) && Number.isFinite(x)&&Number.isFinite(y))points.push({x,y});
      else if(index!==0||!/shift|wavenumber|raman/i.test(line))throw new Error(`Invalid spectrum data on row ${index+1}.`);
    }
    if(points.length<2||points.length>50000)throw new Error('Provide between 2 and 50,000 numeric pairs.');
    points.sort((a,b)=>a.x-b.x);
    if(points[0].x===points.at(-1).x)throw new Error('Provide at least two distinct Raman shifts.');
    return points;
  }
  function renderSpectra(){
    el('k-spectra').textContent=spectra.length;
    el('clear-spectra').disabled=!spectra.length;
    draw('spectrum-chart','spectrum-legend',spectra,'Raman shift (cm⁻¹)','Intensity (a.u.)','Import a calibrated spectrum to view the overlay.',true);
  }
  el('spectra-files').onchange=async event=>{
    const input=event.target, files=[...input.files];
    input.disabled=true;
    try {
      if(!files.length)return;
      if(files.length+spectra.length>4)throw new Error('The overlay holds up to four files. Clear it to start a new comparison.');
      const added=[];
      for(const file of files){
        if(file.size>3e6)throw new Error(`${file.name} exceeds 3 MB.`);
        try { added.push({name:file.name,points:parseSpectrum(await file.text()),color:palette[spectra.length+added.length]}); }
        catch(error){throw new Error(file.name+': '+error.message);}
      }
      spectra.push(...added);renderSpectra();
      el('spectrum-status').textContent=`${spectra.length} spectra in view. Intensities are plotted as imported.`;
    } catch(error){el('spectrum-status').textContent=error.message;}
    finally { input.value='';input.disabled=false; }
  };
  el('clear-spectra').onclick=()=>{spectra=[];renderSpectra();el('spectrum-status').textContent='Overlay cleared.';};
  refresh();renderSpectra();
})();
