// A throwaway test page for the simulator. Never part of the app.
const RUNNER = location.protocol === 'http:' ? '' : 'http://127.0.0.1:8724';
const FILES = ['chrome-aac.mp4', 'chrome.mp4', 'chrome.webm', 'firefox.webm'];
const wait = ms => new Promise(r => setTimeout(r, ms));
const ask = async text => (await fetch(RUNNER + '/', { method: 'POST', body: text })).text();
const log = text => { document.getElementById('o').textContent += text + '\n'; return ask('LOG|' + text); };
const limit = (promise, ms, name) => Promise.race([promise, wait(ms).then(() => { throw new Error(name + ' timed out'); })]);

function openStore() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('sound-check', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('pieces', { autoIncrement: true });
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}
const finish = tx => new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
async function keep(db, name, type, blob) {
  const tx = db.transaction('pieces', 'readwrite');
  tx.objectStore('pieces').add({ name, type, blob });
  return finish(tx);
}
const readAll = db => new Promise((ok, no) => { const r = db.transaction('pieces').objectStore('pieces').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

async function play(blob) {
  const a = new Audio(); a.src = URL.createObjectURL(blob); a.muted = true;
  try {
    await limit(new Promise((ok, no) => { a.onloadedmetadata = ok; a.onerror = () => no(new Error('cannot open: ' + (a.error && a.error.message))); a.load(); }), 8000, 'open');
    await limit(a.play(), 5000, 'play'); await wait(900);
    return `PLAYS length=${a.duration} moved=${a.currentTime.toFixed(2)}`;
  } catch (e) { return 'NO ' + e.message; }
}
async function loudness(blob) {
  try {
    const c = new OfflineAudioContext(1, 44100, 44100);
    const b = await limit(c.decodeAudioData(await blob.arrayBuffer()), 8000, 'decode'); const d = b.getChannelData(0);
    let s = 0; for (const x of d) s += x * x;
    return `loudness=${Math.sqrt(s / d.length).toFixed(4)} seconds=${b.duration.toFixed(2)}`;
  } catch (e) { return 'decode failed ' + e.message; }
}
const pickType = () => ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
async function record(stream, ms, onPiece) {
  const m = new MediaRecorder(stream, { mimeType: pickType(), audioBitsPerSecond: 64000 }); const parts = [];
  m.ondataavailable = e => { if (e.data.size) { parts.push(e.data); if (onPiece) onPiece(e.data, m.mimeType); } };
  m.onerror = e => log('recorder error ' + e.error);
  const stopped = new Promise(r => { m.onstop = r; }); m.start(1000); await wait(ms);
  const before = parts.length; if (m.state !== 'inactive') m.stop(); await limit(stopped, 8000, 'stop');
  return { parts, before, type: m.mimeType, bps: m.audioBitsPerSecond, blob: new Blob(parts, { type: m.mimeType }) };
}
const describe = (r, ms) => `type=${r.type} asked=64000 says=${r.bps} bytes=${r.blob.size} kbps=${Math.round(r.blob.size * 8 / ms)} pieces=${r.parts.length} before-stop=${r.before}`;
async function sendFile(name, blob) {
  const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x);
  await ask(`FILE|${name}|${btoa(s)}`);
}
// A tone made by the page itself, so recording is tested even with no mic.
function toneStream() {
  const c = new AudioContext(); const o = c.createOscillator(); const d = c.createMediaStreamDestination();
  o.frequency.value = 330; o.connect(d); o.start(); return { stream: d.stream, resume: () => c.resume(), state: () => c.state };
}
const mic = fix => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: fix, noiseSuppression: fix, autoGainControl: fix } });
async function step(name, fn) { try { await log(`${name}: ${await fn()}`); } catch (e) { await log(`${name}: FAILED ${e.name} ${e.message}`); } }

async function asking() {
  mic(false).then(s => log('question answered yes, tracks ' + s.getTracks().length), e => log('question ended: ' + e.name));
  await wait(4000); await ask('SHOT|mic-question');
}
async function playAll() {
  for (const f of FILES) await step('play ' + f, async () => {
    const b = await (await fetch(f)).arrayBuffer(); return play(new Blob([b], { type: f.endsWith('mp4') ? 'audio/mp4' : 'audio/webm' }));
  });
}
async function main2(db) {
  await log(navigator.userAgent); await log('address ' + location.href);
  await step('types', async () => ['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4;codecs=opus', 'audio/webm'].map(t => `${t}=${MediaRecorder.isTypeSupported(t)}`).join(' '));
  await playAll();
  await step('keep screen on', async () => { if (!('wakeLock' in navigator)) return 'not offered'; const w = await limit(navigator.wakeLock.request('screen'), 4000, 'wakeLock'); return 'given, released=' + w.released; });
  await step('made-up tone', async () => {
    const t = toneStream(); await limit(t.resume(), 4000, 'resume').catch(() => {}); const r = await record(t.stream, 6000); await sendFile('iphone-tone.mp4', r.blob);
    return `sound=${t.state()} ${describe(r, 6000)} | ${await play(r.blob)} | ${await loudness(r.blob)} | cut short: ${await play(new Blob(r.parts.slice(0, 3), { type: r.type }))}`;
  });
  const stream = async () => toneStream().stream;
  await step('ninety seconds', async () => {
    const s = await stream(); const r = await record(s, 90000); s.getTracks().forEach(x => x.stop());
    await keep(db, 'finished', r.type, r.blob);
    return `tone ${describe(r, 90000)} | ${await play(r.blob)}`;
  });
  const s = await stream(); let n = 0;
  record(s, 60000, (piece, type) => keep(db, 'cut off', type, piece).then(() => { n += 1; }));
  await wait(8500); await log(`killing the app mid-recording, pieces kept: ${n}`); await ask('KILL|');
}
async function micTest() {
  for (const fix of [true, false]) await step('mic, fixing ' + (fix ? 'on' : 'off'), async () => {
    const s = await limit(mic(fix), 10000, 'mic'); const t = s.getAudioTracks()[0]; const g = t.getSettings();
    const r = await record(s, 6000); await sendFile(`iphone-fix-${fix ? 'on' : 'off'}.mp4`, r.blob);
    const text = `${t.label} muted=${t.muted} echo=${g.echoCancellation} noise=${g.noiseSuppression} gain=${g.autoGainControl} rate=${g.sampleRate} ${describe(r, 6000)} | ${await play(r.blob)} | ${await loudness(r.blob)} | cut short: ${await play(new Blob(r.parts.slice(0, 3), { type: r.type }))}`;
    s.getTracks().forEach(x => x.stop()); return text;
  });
}
async function oldPhone() {
  await log(navigator.userAgent);
  await step('types', async () => window.MediaRecorder ? ['audio/mp4;codecs=mp4a.40.2', 'audio/webm'].map(x => `${x}=${MediaRecorder.isTypeSupported(x)}`).join(' ') : 'no recorder');
  await playAll();
}
async function reopened(db) {
  const rows = await readAll(db);
  await log('after the kill, rows found: ' + rows.length);
  for (const name of ['finished', 'cut off']) await step('reopened ' + name, async () => {
    const mine = rows.filter(r => r.name === name); if (!mine.length) return 'GONE';
    const b = new Blob(mine.map(r => r.blob), { type: mine[0].type });
    return `pieces=${mine.length} bytes=${b.size} | ${await play(b)} | ${await loudness(b)}`;
  });
}
(async () => {
  const stage = await ask('STAGE|');
  try { if (stage === 'question') await asking(); else if (stage === 'mic') await micTest(); else if (stage === 'old') await oldPhone(); else { const db = await openStore(); if (stage === 'main') await main2(db); else await reopened(db); } }
  catch (e) { await log('STAGE FAILED ' + stage + ' ' + e.stack); }
  await ask('DONE|');
})();
