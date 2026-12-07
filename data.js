const categories={left:'Left',right:'Right',rear:'Behind',both:'Both lights',mixed:'Several directions',unknown:'Unconfirmed direction',buzzer:'Buzzer only',warning:'Buzzer warning'};
function normalize(row, index) {
  const fail = field => { throw new Error(`Reading ${index + 1} has an invalid ${field} field.`); };
  if (!row || typeof row !== 'object') fail('format');
  const { lampu, buzzer } = row;
  const signal = (v, field) => {
    if (typeof v?.nyala !== 'boolean' || !Number.isFinite(v.freq_hz) || v.freq_hz < 0) fail(field);
    return v.freq_hz > 0 || v.nyala;
  };
  if (!Number.isFinite(row.kecepatan_kmh) || row.kecepatan_kmh < 0) fail('kecepatan_kmh');
  if (!lampu || typeof lampu !== 'object') fail('lampu');
  const sensor = row.sensor ?? {};
  if (typeof sensor !== 'object' || Array.isArray(sensor)) fail('sensor');
  for (const key of ['kiri','kanan','belakang']) {
    if (key in sensor && typeof sensor[key] !== 'boolean') fail('sensor.'+key);
  }
  if ('belakang_memicu_lampu' in lampu && typeof lampu.belakang_memicu_lampu !== 'boolean') fail('belakang_memicu_lampu');
  if ('belakang' in sensor && 'belakang_memicu_lampu' in lampu && sensor.belakang !== lampu.belakang_memicu_lampu) fail('rear sensor status');
  if (typeof buzzer?.warning_mode !== 'boolean') fail('warning_mode');
  const left = signal(lampu.kiri, 'left light'), right = signal(lampu.kanan, 'right light');
  const legacy = lampu.depan_memicu_lampu === true;
  const rearKnown = 'belakang' in sensor || 'belakang_memicu_lampu' in lampu;
  const rear = sensor.belakang ?? lampu.belakang_memicu_lampu ?? false;
  const sensorLeft = sensor.kiri ?? (!legacy && !rear && left && !right);
  const sensorRight = sensor.kanan ?? (!legacy && !rear && right && !left);
  const warning = buzzer.warning_mode;
  const hasGps = row.lat != null || row.lng != null;
  if (hasGps && (!Number.isFinite(row.lat)||!Number.isFinite(row.lng)||Math.abs(row.lat)>90||Math.abs(row.lng)>180)) fail('GPS position');
  const gps=hasGps?[row.lat,row.lng]:null;
  const sound = signal(buzzer, 'buzzer') || warning;
  const time = row.elapsed_ms ?? row.timestamp_ms ?? null;
  if (time !== null && (!Number.isFinite(time) || time < 0)) fail('timestamp');
  const seq = row.sample_seq ?? null;
  if (seq !== null && (!Number.isInteger(seq) || seq < 0)) fail('sample_seq');
  return { epoch: Number.isFinite(row.timestamp_ms) && row.timestamp_ms>=1e12 ? row.timestamp_ms : null, left, right, rear, rearKnown, sensorLeft, sensorRight, legacy, gps, warning, sound, time, seq, index, speed: row.kecepatan_kmh,
    frequencies: [lampu.kiri.freq_hz, lampu.kanan.freq_hz, buzzer.freq_hz] };
}

function parseLog(input) {
  const source = input.trim().replace(/^\uFEFF/, '');
  if (!source) throw new Error('The file is empty.');
  let raw;
  if (source.startsWith('[')) raw = JSON.parse(source);
  else {
    try { const obj = JSON.parse(source); raw = Array.isArray(obj?.samples) ? obj.samples : [obj]; }
    catch { raw = source.split(/\r?\n/).filter(line => line.trim()).map((line, i) => {
      try { return JSON.parse(line); } catch { throw new Error(`Invalid JSON at reading ${i + 1}.`); }
    }); }
  }
  if (!raw.length) throw new Error('The file contains no readings.');
  const ids = new Set(raw.map(row => row?.trip_id).filter(id => id !== undefined && id !== null));
  if (ids.size > 1) throw new Error('Choose a file with one trip ID.');
  return raw.map(normalize);
}

function median(values) {
  const ordered = [...values].sort((a,b) => a-b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}

function summarize(rows) {
  const episodes = [];
  let run = [];
  const timed = rows.length > 1 && rows.every((row, i) =>
    row.time !== null && (!i || row.time > rows[i - 1].time));
  const steps = timed ? rows.slice(1).map((row,i) => row.time - rows[i].time) : [];
  const maxGap = timed ? Math.min(30_000, median(steps) * 5) : 0;
  const observed = { left:false, right:false, rear:false, sound:false };
  let movingMs = 0;
  function close() {
    if (!run.length) return;
    let left=false, right=false, rear=false, warning=false, sound=false, peak=0, maxSpeed=0;
    const patterns = new Set(), allFreq = new Set();
    for (const item of run) {
      left ||= item.left; right ||= item.right; rear ||= item.rear;
      warning ||= item.warning; sound ||= item.sound;
      if (item.rear) patterns.add('rear');
      if (item.sensorLeft) patterns.add('left');
      if (item.sensorRight) patterns.add('right');
      if (!(item.rear||item.sensorLeft||item.sensorRight) && (item.left||item.right||item.legacy)) patterns.add(item.left && item.right ? 'both' : 'unknown');
      for (const hz of item.frequencies) if (hz > 0) { allFreq.add(hz); peak = Math.max(peak,hz); }
      maxSpeed = Math.max(maxSpeed,item.speed);
    }
    const type = patterns.size > 1 ? 'mixed' : [...patterns][0] ?? (warning ? 'warning' : 'buzzer');
    episodes.push({ id:episodes.length+1, from:run[0].index+1, to:run.at(-1).index+1, type,
      startSpeed:run[0].speed, maxSpeed, left, right, rear, gps:run[0].gps, warning, sound, peak,
      frequencies:[...allFreq].sort((a,b)=>a-b),
      elapsed:timed ? run[0].time - rows[0].time : null,
      span:timed ? run.at(-1).time - run[0].time : null });
    run = [];
  }
  for (const [i, row] of rows.entries()) {
    const prev = rows[i-1];
    const seqGap = prev && row.seq !== null && prev.seq !== null && row.seq !== prev.seq+1;
    const timeGap = timed && i > 0 && steps[i - 1] > maxGap;
    if (seqGap || timeGap) close();
    else if (timed && i > 0 && prev.speed > 0) movingMs += steps[i-1];
    for (const key of Object.keys(observed)) observed[key] ||= row[key];
    if (row.left || row.right || row.rear || row.sensorLeft || row.sensorRight || row.sound || row.legacy) run.push(row);
    else close();
  }
  close();
  const counts = Object.fromEntries(Object.keys(categories).map(key => [key,0]));
  episodes.forEach(episode => counts[episode.type]++);
  return { rows, episodes, counts, observed, timed, movingMs, samples:rows.length,
    stopped:episodes.filter(e => e.startSpeed === 0).length,
    warnings:episodes.filter(e => e.warning).length,
    movingAlerts:episodes.filter(e => e.startSpeed > 0).length,
    movingLeft:episodes.filter(e => e.startSpeed > 0 && e.type === 'left').length,
    movingRight:episodes.filter(e => e.startSpeed > 0 && e.type === 'right').length,
    rearKnown:rows.some(row=>row.rearKnown),
    movingRear:rows.some(row=>row.rearKnown) ? episodes.filter(e => e.startSpeed > 0 && e.type === 'rear').length : null };
}

const samples = [
 {name:'Campus loop', minutes:18, zones:['left','rear','left','right','left','rear','left'], start:[-6.3655,106.8270], end:[-6.3594,106.8321]},
 {name:'Evening ride', minutes:14, zones:['rear','right','rear','rear'], start:[-6.3670,106.8341], end:[-6.3741,106.8281]},
 {name:'Quiet morning', minutes:9, zones:[], start:[-6.3595,106.8241], end:[-6.3641,106.8284]}
];
function makeSample(plan){
 const steps=plan.minutes*30;
 const signal=(active,i)=>({nyala:active&&i%2===0,freq_hz:active?2:0});
 const rows=Array.from({length:steps+1},(_,i)=>{
  const t=i/steps;
  const k=plan.zones.findIndex((_,j)=>{const at=Math.floor((j+1)*steps/(plan.zones.length+1));return i>=at&&i<at+4});
  const z=plan.zones[k], rear=z==='rear';
  return {elapsed_ms:i*2000,sample_seq:i,kecepatan_kmh:i===0||i===steps?0:Math.round(24+7*Math.sin(t*14)),lat:plan.start[0]+t*(plan.end[0]-plan.start[0])+0.001*Math.sin(t*8),lng:plan.start[1]+t*(plan.end[1]-plan.start[1])+0.0007*Math.sin(t*14),sensor:{kiri:z==='left',kanan:z==='right',belakang:rear},lampu:{kiri:signal(z==='left'||rear,i),kanan:signal(z==='right'||rear,i),belakang_memicu_lampu:rear},buzzer:{...signal(k>=0&&k%2===0,i),warning_mode:false}};
 });
 return {name:plan.name,demo:true,stats:summarize(rows.map(normalize))};
}

const hourMs = 3600000;
const dayMs = 24 * hourMs;
function periodAt(localMs) {
  const hour = ((localMs % dayMs) + dayMs) % dayMs / hourMs;
  return hour >= 6 && hour < 18 ? 0 : 1;
}
function periodReports(logs, demo) {
  const reports = ['Daytime','Nighttime'].map((name,period) => ({
    name, period, demo, duration:0, complete:true, stats:{rows:[],episodes:[],counts:Object.fromEntries(Object.keys(categories).map(k=>[k,0]))}
  }));
  for (const {rows, start} of logs) {
    const result = summarize(rows);
    const firstTime = rows[0].time;
    const timestamp = row => result.timed ? start + row.time - firstTime : start;
    const steps = result.timed ? rows.slice(1).map((r,i)=>r.time-rows[i].time) : [];
    const gap = steps.length ? Math.min(30000,median(steps)*5) : 0;
    rows.forEach((row,i) => {
      const now = timestamp(row), group = reports[periodAt(now)];
      const prev = rows[i-1];
      const linked = i>0 && (row.seq===null || prev.seq===null || row.seq===prev.seq+1) && (!result.timed || steps[i-1]<=gap);
      group.stats.rows.push({...row,breakBefore:!linked || periodAt(timestamp(prev))!==group.period});
      if (!result.timed) group.complete=false;
      if (!linked || !result.timed) return;
      const before=timestamp(prev), p=periodAt(before);
      if (p===group.period) group.duration+=now-before;
      else {
        const boundary=Math.floor((before-6*hourMs)/(12*hourMs)+1)*12*hourMs+6*hourMs;
        reports[p].duration+=boundary-before;
        group.duration+=now-boundary;
      }
    });
    for (const e of result.episodes) {
      const time=timestamp(rows[e.from-1]), group=reports[periodAt(time)];
      group.stats.episodes.push({...e,id:group.stats.episodes.length+1,localTime:result.timed?time:null});
      group.stats.counts[e.type]++;
    }
  }
  return reports;
}
