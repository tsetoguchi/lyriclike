// A throwaway page: does recording hold up on a real phone? Never part of the app.
const LIMIT_MS = 180000;
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'];
const el = id => document.getElementById(id);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let cleanup = false;
let now = null;

const opened = new Promise((ok, no) => {
  const r = indexedDB.open('mic-test', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('takes', { keyPath: 'id' });
    r.result.createObjectStore('pieces', { autoIncrement: true }).createIndex('take', 'take');
  };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function put(store, value) {
  const tx = (await opened).transaction(store, 'readwrite'); tx.objectStore(store).put(value);
  return new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
}
async function all(store) {
  const r = (await opened).transaction(store).objectStore(store).getAll();
  return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}

function note(text) {
  if (!now) return;
  now.take.events.push(`${clock((Date.now() - now.take.started) / 1000)} ${text}`);
  put('takes', now.take).catch(() => {});
}

async function keepScreenOn() {
  try { now.lock = await navigator.wakeLock.request('screen'); note('screen kept on'); now.lock.onrelease = () => note('screen may turn off'); }
  catch (e) { note(`could not keep the screen on (${e.name})`); }
}

async function start() {
  el('go').disabled = true; el('say').textContent = '';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: cleanup, noiseSuppression: cleanup, autoGainControl: cleanup } });
  } catch (e) {
    el('say').textContent = `The mic didn't open: ${e.name}. ${e.message}`; el('go').disabled = false; return;
  }
  const recorder = new MediaRecorder(stream, { mimeType: TYPES.find(t => MediaRecorder.isTypeSupported(t)), audioBitsPerSecond: 64000 });
  const take = { id: Date.now(), started: Date.now(), cleanup, type: recorder.mimeType, events: [], ended: null };
  now = { take, recorder, stream, saves: [] };
  const mine = now;
  await put('takes', take);
  recorder.ondataavailable = e => { if (e.data.size) mine.saves.push(put('pieces', { take: take.id, blob: e.data }).catch(err => { el('say').textContent = `Could not keep a piece: ${err}`; })); };
  recorder.onerror = e => note(`recorder error ${e.error && e.error.name}`);
  recorder.onstop = () => finish(mine);
  const track = stream.getAudioTracks()[0];
  track.onmute = () => note('mic cut off'); track.onunmute = () => note('mic back'); track.onended = () => note('mic ended by the phone');
  recorder.start(1000);
  keepScreenOn();
  el('go').textContent = 'Stop'; el('go').classList.add('on'); el('go').disabled = false;
  mine.tick = setInterval(() => {
    const ms = Date.now() - take.started; el('time').textContent = clock(ms / 1000);
    if (ms >= LIMIT_MS) stop('3 minutes');
  }, 250);
}
function stop(why) {
  if (!now || now.recorder.state === 'inactive') return;
  now.why = why; now.recorder.stop();
}
async function finish(mine) {
  clearInterval(mine.tick);
  mine.take.ended = Date.now(); note(`stopped: ${mine.why || 'by the phone'}`);
  mine.stream.getTracks().forEach(t => t.stop()); if (mine.lock) { mine.lock.onrelease = null; mine.lock.release().catch(() => {}); }
  await Promise.all(mine.saves); await put('takes', mine.take);
  now = null; el('time').textContent = ''; el('go').textContent = 'Record'; el('go').classList.remove('on');
  draw();
}

// The real length of the sound, which can be shorter than the clock said.
async function soundLength(blob) {
  const ctx = new OfflineAudioContext(1, 8000, 8000);
  try { return (await ctx.decodeAudioData(await blob.arrayBuffer())).duration; } catch { return null; }
}
async function draw() {
  const [takes, pieces] = [await all('takes'), await all('pieces')];
  const box = document.createDocumentFragment();
  for (const take of takes.sort((a, b) => b.id - a.id)) {
    if (now && now.take.id === take.id) continue;
    const mine = pieces.filter(p => p.take === take.id).map(p => p.blob); const blob = new Blob(mine, { type: take.type });
    const div = document.createElement('div'); div.className = 'take';
    const name = document.createElement('b'); name.textContent = `Recording ${takes.length - takes.indexOf(take)}, cleanup ${take.cleanup ? 'on' : 'off'}`;
    const facts = document.createElement('div'); facts.className = 'quiet';
    const asked = take.ended ? clock((take.ended - take.started) / 1000) : 'unknown, the page was closed';
    const length = mine.length ? await soundLength(blob) : null;
    facts.textContent = `Sound ${length === null ? 'could not be read' : clock(length)}. Clock ${asked}. ${Math.round(blob.size / 1024)} KB.`;
    div.append(name, facts);
    if (mine.length) { const a = document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(blob); div.append(a); }
    for (const e of take.events) { const p = document.createElement('div'); p.className = 'quiet'; p.textContent = e; div.append(p); }
    box.append(div);
  }
  el('takes').replaceChildren(box); el('none').hidden = takes.length > 0;
}

document.addEventListener('visibilitychange', () => {
  note(document.hidden ? 'page hidden' : 'page back');
  if (!document.hidden && now && (!now.lock || now.lock.released)) keepScreenOn();
});
for (const id of ['off', 'on']) el(id).onclick = () => {
  cleanup = id === 'on'; el('off').setAttribute('aria-pressed', !cleanup); el('on').setAttribute('aria-pressed', cleanup);
};
el('go').onclick = () => (now ? stop('you tapped Stop') : start());
if (!navigator.mediaDevices || !window.MediaRecorder) { el('say').textContent = 'This browser can\'t record. Open the page in Safari.'; el('go').disabled = true; }
draw().catch(e => { el('say').textContent = `Could not read saved recordings: ${e}`; });
