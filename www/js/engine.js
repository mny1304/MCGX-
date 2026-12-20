const MAP_W = 640, MAP_H = 320;
const TOTAL_PROVS = 1200;

const OWNER_RGB = [
  [16, 185, 110],  // 0: ایران
  [215, 45, 75],   // 1: اروپا / روم
  [235, 160, 20],  // 2: چین / شرق
  [15, 175, 225],  // 3: مصر / آفریقا
  [135, 75, 235],  // 4: آمریکا / غرب
  [65, 130, 70],   // 5: روسیه / شمال
  [240, 110, 40],  // 6: هند
  [40, 200, 160],  // 7: برزیل / جنوب
  [48, 62, 84]     // 8: سرزمین آزاد
];
const OWNER_FA = ['ایران', 'اروپا / روم', 'سلسله شرق', 'مصر / آفریقا', 'فدراسیون غرب', 'امپراتوری شمال', 'هند', 'اتحاد جنوب', 'سرزمین آزاد'];
const OWNER_EN = ['Iran', 'Europe / Rome', 'East Dynasty', 'Egypt / Africa', 'West Fed.', 'North Empire', 'India', 'South Union', 'Neutral'];

const SCENARIOS = [
  { id: 'modern', fa: '🌍 جهان مدرن (2026) — ۸ ابرقدرت کامل', en: '🌍 Modern World (2026) — 8 Powers' },
  { id: 'ancient', fa: '🏛️ امپراتوری‌های باستان (500 BC)', en: '🏛️ Ancient Empires (500 BC)' },
  { id: 'shattered', fa: '⚔️ جهان تکه‌تکه (1444) — فتح سرزمین‌های آزاد', en: '⚔️ Shattered World (1444)' }
];

// ۱. موتور موسیقی حماسی آفلاین + افکت صدا (Web Audio API)
let audioCtx = null, bgmOn = false, bgmTimer = null;
function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}
function playSfx(type) {
  initAudio();
  const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.connect(gain); gain.connect(audioCtx.destination);
  const now = audioCtx.currentTime;
  if (type === 'click') {
    osc.type = 'sine'; osc.frequency.setValueAtTime(540, now);
    gain.gain.setValueAtTime(0.06, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.start(now); osc.stop(now + 0.05);
  } else if (type === 'coin') {
    osc.type = 'triangle'; osc.frequency.setValueAtTime(880, now); osc.frequency.setValueAtTime(1320, now + 0.06);
    gain.gain.setValueAtTime(0.08, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.start(now); osc.stop(now + 0.15);
  } else if (type === 'war') {
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(130, now); osc.frequency.linearRampToValueAtTime(85, now + 0.25);
    gain.gain.setValueAtTime(0.11, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.start(now); osc.stop(now + 0.28);
  }
}

// پخش موسیقی حماسی آرام (آکوردهای D-Minor / Bb / C / A)
const chords = [[146.8, 220, 293.6], [116.5, 174.6, 233], [130.8, 196, 261.6], [110, 164.8, 220]];
let chordIdx = 0;
function playMusicStep() {
  if (!bgmOn) return;
  initAudio();
  const now = audioCtx.currentTime;
  chords[chordIdx].forEach((freq) => {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.025, now + 0.8);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.1);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 3.2);
  });
  chordIdx = (chordIdx + 1) % chords.length;
}
function toggleMusic() {
  bgmOn = !bgmOn;
  document.getElementById('bgm-btn').classList.toggle('active', bgmOn);
  clearInterval(bgmTimer);
  if (bgmOn) { playMusicStep(); bgmTimer = setInterval(playMusicStep, 3200); }
}
document.getElementById('bgm-btn').onclick = toggleMusic;

// تمام‌صفحه و قفل حالت افقی روی گوشی
async function toggleFullscreenLandscape() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {});
    } else {
      await document.exitFullscreen();
    }
  } catch (e) {}
}
document.getElementById('fs-btn').onclick = toggleFullscreenLandscape;
document.getElementById('menu-fs-btn').onclick = toggleFullscreenLandscape;

// دیتابیس IndexedDB
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open('MCGX_DB_V1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('saves');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function dbSave(data) { (await openDB()).transaction('saves', 'readwrite').objectStore('saves').put(data, 'slot1'); }
async function dbLoad() {
  const db = await openDB();
  return new Promise(res => {
    const req = db.transaction('saves', 'readonly').objectStore('saves').get('slot1');
    req.onsuccess = () => res(req.result); req.onerror = () => res(null);
  });
}

// ۲. تولید نقشه قاره‌ای دقیق‌تر و ۱,۲۰۰ استان
const landMask = new Uint8Array(MAP_W * MAP_H);
const provIdMap = new Int16Array(MAP_W * MAP_H).fill(-1);
const coords = new Float32Array(TOTAL_PROVS * 2);

const blobs = [
  // اروپا
  [335, 78, 46, 26], [312, 92, 24, 16],
  // روسیه و شمال آسیا
  [445, 62, 115, 28],
  // خاورمیانه و ایران
  [408, 118, 36, 24], [390, 134, 24, 18],
  // هند و جنوب آسیا
  [456, 140, 24, 30],
  // چین و شرق آسیا
  [512, 112, 54, 34], [552, 148, 22, 16],
  // آفریقا
  [345, 168, 44, 38], [362, 212, 28, 38],
  // آمریکای شمالی
  [135, 86, 68, 38], [168, 128, 28, 22],
  // آمریکای جنوبی
  [208, 206, 34, 52],
  // استرالیا
  [546, 226, 36, 24]
];

for (let y = 0; y < MAP_H; y++) {
  for (let x = 0; x < MAP_W; x++) {
    const w = Math.sin(x * 0.07) * 5 + Math.cos(y * 0.09) * 5;
    let isLand = 0;
    for (let b = 0; b < blobs.length; b++) {
      const dx = (x + w - blobs[b][0]) / blobs[b][2];
      const dy = (y + w - blobs[b][1]) / blobs[b][3];
      if (dx * dx + dy * dy <= 1.0) { isLand = 1; break; }
    }
    landMask[y * MAP_W + x] = isLand;
  }
}

const queue = new Int32Array(MAP_W * MAP_H);
let qHead = 0, qTail = 0, placed = 0, seedRng = 1304;
function rand() { seedRng = (seedRng * 16807) % 2147483647; return (seedRng - 1) / 2147483646; }

while (placed < TOTAL_PROVS) {
  const rx = Math.floor(rand() * MAP_W), ry = Math.floor(rand() * MAP_H);
  const idx = ry * MAP_W + rx;
  if (landMask[idx] === 1 && provIdMap[idx] === -1) {
    provIdMap[idx] = placed;
    coords[placed * 2] = 90 - (ry / MAP_H) * 180;
    coords[placed * 2 + 1] = (rx / MAP_W) * 360 - 180;
    queue[qTail++] = idx;
    placed++;
  }
}
const dirs = [-1, 1, -MAP_W, MAP_W];
while (qHead < qTail) {
  const curr = queue[qHead++], id = provIdMap[curr], cx = curr % MAP_W;
  for (let d = 0; d < 4; d++) {
    const nxt = curr + dirs[d];
    if (nxt < 0 || nxt >= MAP_W * MAP_H || Math.abs((nxt % MAP_W) - cx) > 1) continue;
    if (landMask[nxt] === 1 && provIdMap[nxt] === -1) { provIdMap[nxt] = id; queue[qTail++] = nxt; }
  }
}

const neighborSets = Array.from({ length: TOTAL_PROVS }, () => new Set());
for (let y = 0; y < MAP_H - 1; y++) {
  for (let x = 0; x < MAP_W - 1; x++) {
    const a = provIdMap[y * MAP_W + x];
    if (a < 0) continue;
    const b = provIdMap[y * MAP_W + x + 1], c = provIdMap[(y + 1) * MAP_W + x];
    if (b >= 0 && b !== a) { neighborSets[a].add(b); neighborSets[b].add(a); }
    if (c >= 0 && c !== a) { neighborSets[a].add(c); neighborSets[c].add(a); }
  }
}
const neighbors = neighborSets.map(s => Array.from(s));

const mapCanvas = document.createElement('canvas');
mapCanvas.width = MAP_W; mapCanvas.height = MAP_H;
const mapCtx = mapCanvas.getContext('2d');
const imgData = mapCtx.createImageData(MAP_W, MAP_H);
const mapTex = new THREE.CanvasTexture(mapCanvas);
mapTex.minFilter = THREE.LinearFilter; mapTex.magFilter = THREE.NearestFilter;

let currentOwners = new Int8Array(TOTAL_PROVS).fill(8);
let currentEco = new Int32Array(TOTAL_PROVS), currentArmy = new Int32Array(TOTAL_PROVS);
let currentRelations = {}, empCounts = [], empArmies = [], empEcos = [], empScores = [];
let playerEmp = 0, scenario = 'modern', taxRate = 25, stability = 85, techPoints = 0;
let tech = { mil: 1, eco: 1, adm: 1 };
let selectedId = -1, inMenu = true, lang = 'fa', mapMode = 'pol', activeDash = null;
let battleFlashes = new Set();

function redrawMap() {
  const data = imgData.data;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const idx = y * MAP_W + x, p = idx * 4, id = provIdMap[idx];
      if (id === -1) {
        const grid = (x % 32 === 0 || y % 32 === 0) ? 7 : 0;
        data[p] = 6 + grid; data[p + 1] = 20 + grid; data[p + 2] = 44 + grid * 2; data[p + 3] = 255;
      } else {
        const own = currentOwners[id];
        let r, g, b;
        if (mapMode === 'eco') { const t = Math.min(1, currentEco[id] / 85); r = 20 + t * 235; g = 35 + t * 180; b = 30; }
        else if (mapMode === 'mil') { const t = Math.min(1, currentArmy[id] / 28000); r = 35 + t * 220; g = 25 + (1 - t) * 40; b = 45; }
        else { r = OWNER_RGB[own][0]; g = OWNER_RGB[own][1]; b = OWNER_RGB[own][2]; }

        const rightId = x + 1 < MAP_W ? provIdMap[idx + 1] : -1;
        const downId = y + 1 < MAP_H ? provIdMap[idx + MAP_W] : -1;
        const isCoast = (rightId === -1 || downId === -1);
        const isProvBorder = (rightId !== id || downId !== id);
        const isEmpireBorder = (rightId >= 0 && currentOwners[rightId] !== own) || (downId >= 0 && currentOwners[downId] !== own);

        if (battleFlashes.has(id)) { r = 255; g = 230; b = 80; }
        else if (id === selectedId) { r = Math.min(255, r + 110); g = Math.min(255, g + 110); b = Math.min(255, b + 110); }
        else if (isCoast) { r = 0; g = 185; b = 235; }
        else if (isEmpireBorder) { r *= 0.28; g *= 0.28; b *= 0.28; }
        else if (isProvBorder) { r *= 0.78; g *= 0.78; b *= 0.78; }

        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
  }
  mapCtx.putImageData(imgData, 0, 0);
  mapTex.needsUpdate = true;
}

// ۳. صحنه Three.js
const wrap = document.getElementById('canvas-wrap');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
wrap.appendChild(renderer.domElement);

const flatGroup = new THREE.Group();
const flatMap = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ map: mapTex }));
flatGroup.add(flatMap); flatGroup.visible = false; scene.add(flatGroup);

const globeGroup = new THREE.Group();
const globeMesh = new THREE.Mesh(new THREE.SphereGeometry(1.6, 48, 48), new THREE.MeshBasicMaterial({ map: mapTex }));
globeGroup.add(globeMesh);
globeGroup.add(new THREE.Mesh(new THREE.SphereGeometry(1.68, 32, 32), new THREE.MeshBasicMaterial({ color: 0x00c8ff, transparent: true, opacity: 0.12, side: THREE.BackSide })));
scene.add(globeGroup);

camera.position.set(0, 0, 4.4);
let viewMode = 'flat';

// منوی اصلی
function renderMenu() {
  const isFa = lang === 'fa';
  document.documentElement.dir = isFa ? 'rtl' : 'ltr';
  document.getElementById('menu-sub').textContent = isFa ? 'موتور اختصاصی استراتژی جهانی' : 'Grand Strategy Engine';
  document.getElementById('lbl-scen').textContent = isFa ? '۱. انتخاب سناریو:' : '1. Choose Scenario:';
  document.getElementById('lbl-emp').textContent = isFa ? '۲. انتخاب امپراتوری (۸ ابرقدرت):' : '2. Choose Empire (8 Powers):';
  document.getElementById('start-btn').textContent = isFa ? '⚔️ شروع بازی جدید' : '⚔️ Start New Game';
  document.getElementById('continue-btn').textContent = isFa ? '📂 ادامه بازی ذخیره شده' : '📂 Continue Saved Game';
  document.getElementById('menu-fs-btn').textContent = isFa ? '⛶ حالت افقی' : '⛶ Landscape';
  document.getElementById('menu-lang-btn').textContent = isFa ? 'English' : 'فارسی';

  const sBox = document.getElementById('scen-selector'); sBox.innerHTML = '';
  SCENARIOS.forEach(sc => {
    const d = document.createElement('div');
    d.className = 'opt-card' + (sc.id === scenario ? ' selected' : '');
    d.textContent = isFa ? sc.fa : sc.en;
    d.onclick = () => { playSfx('click'); scenario = sc.id; renderMenu(); };
    sBox.appendChild(d);
  });

  const eBox = document.getElementById('emp-selector'); eBox.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const d = document.createElement('div');
    d.className = 'opt-card' + (i === playerEmp ? ' selected' : '');
    d.innerHTML = `<span class="dot" style="background:rgb(${OWNER_RGB[i].join(',')})"></span><span>${isFa ? OWNER_FA[i] : OWNER_EN[i]}</span>`;
    d.onclick = () => { playSfx('click'); playerEmp = i; renderMenu(); };
    eBox.appendChild(d);
  }
}
renderMenu();

function enterGame() {
  inMenu = false;
  document.getElementById('main-menu').style.display = 'none';
  document.getElementById('game-hud').style.display = 'block';
  viewMode = 'flat'; flatGroup.visible = true; globeGroup.visible = false;
  camera.position.set(1.2, 0.25, 3.8);
  document.getElementById('emp-badge').textContent = lang === 'fa' ? OWNER_FA[playerEmp] : OWNER_EN[playerEmp];
  document.getElementById('view-btn').textContent = '🌍';
}

document.getElementById('view-btn').onclick = () => {
  playSfx('click');
  viewMode = viewMode === 'flat' ? 'globe' : 'flat';
  flatGroup.visible = viewMode === 'flat'; globeGroup.visible = viewMode === 'globe';
  document.getElementById('view-btn').textContent = viewMode === 'flat' ? '🌍' : '🗺️';
  if (viewMode === 'globe') { camera.position.set(0, 0, 4.5); globeGroup.rotation.set(0.45, -2.4, 0); }
  else camera.position.set(1.2, 0.25, 3.8);
};

document.getElementById('home-btn').onclick = () => {
  playSfx('click'); inMenu = true; activeDash = null;
  document.getElementById('game-hud').style.display = 'none';
  document.getElementById('dash-modal').style.display = 'none';
  document.getElementById('prov-panel').style.display = 'none';
  document.getElementById('main-menu').style.display = 'flex';
  flatGroup.visible = false; globeGroup.visible = true; camera.position.set(0, 0, 4.4);
  renderMenu();
};
document.getElementById('menu-lang-btn').onclick = () => { playSfx('click'); lang = lang === 'fa' ? 'en' : 'fa'; renderMenu(); };

function setMapMode(m, btnId) {
  playSfx('click'); mapMode = m;
  ['m-pol', 'm-eco', 'm-mil'].forEach(id => document.getElementById(id).classList.remove('active'));
  document.getElementById(btnId).classList.add('active'); redrawMap();
}
document.getElementById('m-pol').onclick = () => setMapMode('pol', 'm-pol');
document.getElementById('m-eco').onclick = () => setMapMode('eco', 'm-eco');
document.getElementById('m-mil').onclick = () => setMapMode('mil', 'm-mil');

// ۴. داشبوردهای مدیریتی (بودجه، فناوری، دیپلماسی، رتبه‌بندی)
function openDash(type) {
  playSfx('click'); activeDash = type;
  const isFa = lang === 'fa';
  const title = document.getElementById('dash-title');
  const body = document.getElementById('dash-body');
  body.innerHTML = '';

  if (type === 'budget') {
    title.textContent = isFa ? '📊 بودجه و مالیات امپراتوری' : '📊 Empire Budget & Taxes';
    body.innerHTML = `
      <div class="list-row"><span>${isFa ? 'نرخ مالیات فعلی:' : 'Tax Rate:'}</span><strong id="tax-val">${taxRate}%</strong></div>
      <input type="range" id="tax-slider" min="10" max="50" step="5" value="${taxRate}" />
      <div class="list-row"><span>${isFa ? 'ثبات و رضایت مردم:' : 'Stability:'}</span><strong>⚖️ ${stability}%</strong></div>
      <div style="font-size:10px;color:#9ab3d4;margin-top:6px;">${isFa ? 'مالیات بالای ۳۰٪ درآمد را زیاد می‌کند اما ثبات کشور را کم می‌کند.' : 'Tax above 30% boosts income but reduces stability.'}</div>`;
    document.getElementById('tax-slider').oninput = (ev) => {
      taxRate = Number(ev.target.value);
      document.getElementById('tax-val').textContent = taxRate + '%';
      worker.postMessage({ type: 'setTax', val: taxRate });
    };
  }
  else if (type === 'tech') {
    title.textContent = (isFa ? '🔬 فناوری | امتیاز تحقیق: ' : '🔬 Technology | Points: ') + techPoints;
    const items = [
      { k: 'mil', fa: '⚔️ فناوری نظامی (کاهش هزینه فتح + دفاع قوی‌تر)', en: '⚔️ Military Tech (Cheaper conquest + stronger defense)' },
      { k: 'eco', fa: '💰 فناوری اقتصادی (+۱۸٪ درآمد کل کشور)', en: '💰 Economy Tech (+18% total income)' },
      { k: 'adm', fa: '📜 فناوری اداری (+۲۰٪ سرعت تحقیق)', en: '📜 Admin Tech (+20% research speed)' }
    ];
    items.forEach(it => {
      const cost = tech[it.k] * 250;
      const row = document.createElement('div'); row.className = 'list-row';
      row.innerHTML = `<div><strong>${isFa ? it.fa : it.en}</strong><br><span style="color:#00c8ff">Lv.${tech[it.k]}</span></div>`;
      const btn = document.createElement('button'); btn.className = 'btn primary';
      btn.textContent = `${cost} 🔬`;
      btn.onclick = () => worker.postMessage({ type: 'buyTech', key: it.k });
      row.appendChild(btn); body.appendChild(row);
    });
  }
  else if (type === 'diplo') {
    title.textContent = isFa ? '🤝 دیپلماسی جهانی' : '🤝 World Diplomacy';
    const relText = { neutral: isFa ? 'بی‌طرف' : 'Neutral', ally: isFa ? 'متحد 🤝' : 'Allied', war: isFa ? 'جنگ ⚔️' : 'At War' };
    for (let emp = 0; emp < 8; emp++) {
      if (emp === playerEmp) continue;
      const rel = currentRelations[emp] || 'neutral';
      const row = document.createElement('div'); row.className = 'list-row';
      row.innerHTML = `<div><strong style="color:rgb(${OWNER_RGB[emp].join(',')})">${isFa ? OWNER_FA[emp] : OWNER_EN[emp]}</strong><br><span style="font-size:10px;color:#9ab3d4">🗺️ ${empCounts[emp]} | ${relText[rel]}</span></div>`;
      const btns = document.createElement('div'); btns.style.display = 'flex'; btns.style.gap = '4px';
      if (rel !== 'war') { const b = document.createElement('button'); b.className = 'btn danger'; b.textContent = '⚔️'; b.onclick = () => worker.postMessage({ type: 'setRelation', emp, rel: 'war' }); btns.appendChild(b); }
      if (rel === 'war') { const b = document.createElement('button'); b.className = 'btn success'; b.textContent = '🕊️ 3K'; b.onclick = () => worker.postMessage({ type: 'setRelation', emp, rel: 'peace' }); btns.appendChild(b); }
      if (rel === 'neutral') { const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = '🤝 5K'; b.onclick = () => worker.postMessage({ type: 'setRelation', emp, rel: 'ally' }); btns.appendChild(b); }
      row.appendChild(btns); body.appendChild(row);
    }
  }
  else if (type === 'rank') {
    title.textContent = isFa ? '🏆 رتبه‌بندی کامل ابرقدرت‌ها' : '🏆 Great Powers Ranking';
    const sorted = [0,1,2,3,4,5,6,7].sort((a, b) => (empScores[b] || 0) - (empScores[a] || 0));
    sorted.forEach((emp, idx) => {
      const row = document.createElement('div'); row.className = 'list-row';
      const tag = emp === playerEmp ? (isFa ? ' (تو)' : ' (You)') : '';
      row.innerHTML = `<div><strong>#${idx+1} <span style="color:rgb(${OWNER_RGB[emp].join(',')})">${isFa ? OWNER_FA[emp] : OWNER_EN[emp]}${tag}</span></strong></div>
        <div style="font-size:10px;color:#cbd8eb">⭐ ${empScores[emp]} | 🗺️ ${empCounts[emp]} | ⚔️ ${Math.floor(empArmies[emp]/1000)}K</div>`;
      body.appendChild(row);
    });
  }
  document.getElementById('dash-modal').style.display = 'block';
}
document.getElementById('btn-budget').onclick = () => openDash('budget');
document.getElementById('btn-tech').onclick = () => openDash('tech');
document.getElementById('btn-diplo').onclick = () => openDash('diplo');
document.getElementById('btn-rank').onclick = () => openDash('rank');
document.getElementById('close-dash').onclick = () => { activeDash = null; document.getElementById('dash-modal').style.display = 'none'; };

// ۵. ارتباط با Web Worker
const worker = new Worker('js/sim.worker.js');
let hudGold = 30000, toastTimer = null;
function showNews(fa, en) {
  const el = document.getElementById('news-toast');
  el.textContent = lang === 'fa' ? fa : en; el.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

function renderProvPanel(d) {
  const isFa = lang === 'fa';
  document.getElementById('prov-title').textContent = (isFa ? 'استان #' : 'Province #') + (d.id + 1);
  document.getElementById('st-owner').textContent = (isFa ? 'مالک: ' : 'Owner: ') + (isFa ? OWNER_FA[d.owner] : OWNER_EN[d.owner]);
  document.getElementById('st-pop').textContent = (isFa ? 'جمعیت: ' : 'Pop: ') + d.pop.toLocaleString();
  document.getElementById('st-army').textContent = (isFa ? 'پادگان: ' : 'Army: ') + d.army.toLocaleString();
  document.getElementById('st-eco').textContent = (isFa ? 'درآمد: ' : 'Inc: ') + '+' + d.eco + ' 🪙';
  const acts = document.getElementById('action-buttons'); acts.innerHTML = '';
  if (d.owner === playerEmp) {
    const b1 = document.createElement('button'); b1.className = 'btn success';
    b1.textContent = isFa ? 'سربازگیری (1500🪙)' : 'Recruit (1500🪙)';
    b1.onclick = () => { playSfx('coin'); worker.postMessage({ type: 'recruit', id: d.id }); };
    const b2 = document.createElement('button'); b2.className = 'btn primary';
    b2.textContent = isFa ? 'توسعه (2000🪙)' : 'Develop (2000🪙)';
    b2.onclick = () => { playSfx('coin'); worker.postMessage({ type: 'upgrade', id: d.id }); };
    acts.append(b1, b2);
  } else {
    const atk = document.createElement('button'); atk.className = 'btn danger';
    atk.textContent = isFa ? '⚔️ حمله و فتح استان' : '⚔️ Conquer Province';
    atk.onclick = () => worker.postMessage({ type: 'conquer', id: d.id });
    acts.append(atk);
  }
  document.getElementById('prov-panel').style.display = 'block';
}

function updateTopHud(fps) {
  document.getElementById('hud-gold').textContent = `🪙 ${Math.floor(hudGold).toLocaleString()}`;
  document.getElementById('hud-stab').textContent = `⚖️ ${stability}%`;
  document.getElementById('hud-provs').textContent = `🗺️ ${empCounts[playerEmp] || 0}/${TOTAL_PROVS}`;
  if (fps !== undefined) document.getElementById('hud-fps').textContent = `FPS: ${fps}`;
}

worker.onmessage = async (e) => {
  const d = e.data;
  if (d.type === 'ready' || d.type === 'loaded') {
    currentOwners = d.owners; currentEco = d.eco; currentArmy = d.army;
    currentRelations = d.relations; empCounts = d.empCounts; empArmies = d.empArmies;
    empEcos = d.empEcos; empScores = d.empScores; playerEmp = d.playerEmp;
    hudGold = d.playerGold; taxRate = d.taxRate; stability = d.stability;
    techPoints = d.techPoints; tech = d.tech;
    document.getElementById('date-text').textContent = d.date;
    redrawMap(); updateTopHud();
    if (d.type === 'loaded') { enterGame(); playSfx('coin'); showNews('📂 بازی بارگذاری شد!', '📂 Game loaded!'); }
  } else if (d.type === 'tickDone') {
    document.getElementById('date-text').textContent = d.date;
    hudGold = d.playerGold; stability = d.stability; techPoints = d.techPoints;
    empCounts = d.empCounts; empArmies = d.empArmies; empEcos = d.empEcos; empScores = d.empScores;
    updateTopHud();
    if (d.battles && d.battles.length) {
      d.battles.forEach(b => battleFlashes.add(b));
      setTimeout(() => { d.battles.forEach(b => battleFlashes.delete(b)); redrawMap(); }, 280);
    }
    if (d.owners) { currentOwners = d.owners; if (d.army) currentArmy = d.army; redrawMap(); }
    if (d.aiEvent) { playSfx('war'); showNews(`⚠️ ${OWNER_FA[d.aiEvent.emp]} استان #${d.aiEvent.prov} را گرفت!`, `⚠️ ${OWNER_EN[d.aiEvent.emp]} took Prov #${d.aiEvent.prov}!`); }
  } else if (d.type === 'techUpdated') {
    tech = d.tech; techPoints = d.techPoints; playSfx('coin'); openDash('tech');
    showNews('🔬 فناوری ارتقا یافت!', '🔬 Technology upgraded!');
  } else if (d.type === 'noTech') {
    showNews(`امتیاز تحقیق کافی نیست! نیاز: ${d.need} 🔬`, `Need ${d.need} 🔬 research points!`);
  } else if (d.type === 'diploUpdated') {
    currentRelations = d.relations; hudGold = d.playerGold; playSfx(d.rel === 'war' ? 'war' : 'coin');
    openDash('diplo'); updateTopHud();
  } else if (d.type === 'needWar') {
    playSfx('war'); showNews(`اول در 🤝 دیپلماسی به ${OWNER_FA[d.emp]} اعلام جنگ کن!`, `Declare war on ${OWNER_EN[d.emp]} first!`);
  } else if (d.type === 'provInfo') {
    if (d.playerGold !== undefined) hudGold = d.playerGold;
    if (d.empArmies) empArmies = d.empArmies; if (d.empEcos) empEcos = d.empEcos; if (d.empScores) empScores = d.empScores;
    if (d.armyArr) { currentArmy = d.armyArr; if (mapMode === 'mil') redrawMap(); }
    if (d.ecoArr) { currentEco = d.ecoArr; if (mapMode === 'eco') redrawMap(); }
    updateTopHud(); renderProvPanel(d);
  } else if (d.type === 'conquered') {
    playSfx('coin'); currentOwners[d.id] = playerEmp; if (d.armyArr) currentArmy = d.armyArr;
    empCounts = d.empCounts; empArmies = d.empArmies; empEcos = d.empEcos; empScores = d.empScores;
    hudGold = d.playerGold; battleFlashes.add(d.id); redrawMap(); updateTopHud();
    setTimeout(() => { battleFlashes.delete(d.id); redrawMap(); }, 320);
    showNews(`🚩 استان #${d.id + 1} فتح شد!`, `🚩 Province #${d.id + 1} annexed!`);
    renderProvPanel(d);
  } else if (d.type === 'noGold') {
    showNews(`طلای کافی نداری! نیاز: ${d.need.toLocaleString()}🪙`, `Need ${d.need.toLocaleString()}🪙!`);
  } else if (d.type === 'saveData') {
    await dbSave(d.data); playSfx('coin'); showNews('💾 بازی ذخیره شد!', '💾 Game saved!');
  }
};

worker.postMessage({ type: 'init', coords, neighbors, playerEmp, scenario });
document.getElementById('start-btn').onclick = () => { playSfx('coin'); worker.postMessage({ type: 'init', coords, neighbors, playerEmp, scenario }); enterGame(); };
document.getElementById('continue-btn').onclick = async () => {
  const s = await dbLoad(); if (s) worker.postMessage({ type: 'loadSave', data: s }); else showNews('فایل ذخیره‌ای نیست!', 'No save found!');
};
document.getElementById('save-btn').onclick = () => worker.postMessage({ type: 'exportSave' });

// کنترل دوربین و کلیک
let isDragging = false, moved = 0, prevX = 0, prevY = 0, pinchDist = 0;
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (e) => { if (!inMenu) { isDragging = true; moved = 0; prevX = e.clientX; prevY = e.clientY; } });
window.addEventListener('pointermove', (e) => {
  if (!isDragging || inMenu) return;
  const dx = e.clientX - prevX, dy = e.clientY - prevY; moved += Math.abs(dx) + Math.abs(dy);
  if (viewMode === 'flat') {
    const p = camera.position.z * 0.0022;
    camera.position.x = Math.max(-4.6, Math.min(4.6, camera.position.x - dx * p));
    camera.position.y = Math.max(-2.3, Math.min(2.3, camera.position.y + dy * p));
  } else {
    globeGroup.rotation.y += dx * 0.007;
    globeGroup.rotation.x = Math.max(-1.4, Math.min(1.4, globeGroup.rotation.x + dy * 0.007));
  }
  prevX = e.clientX; prevY = e.clientY;
});
window.addEventListener('pointerup', (e) => {
  if (isDragging && !inMenu && moved < 10) {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(viewMode === 'flat' ? flatMap : globeMesh);
    if (hits.length > 0 && hits[0].uv) {
      const px = Math.min(MAP_W - 1, Math.max(0, Math.floor(hits[0].uv.x * MAP_W)));
      const py = Math.min(MAP_H - 1, Math.max(0, Math.floor((1 - hits[0].uv.y) * MAP_H)));
      const id = provIdMap[py * MAP_W + px];
      if (id >= 0) { playSfx('click'); selectedId = id; redrawMap(); worker.postMessage({ type: 'getProv', id }); }
    }
  }
  isDragging = false;
});
window.addEventListener('wheel', (e) => { if (!inMenu) camera.position.z = Math.max(viewMode === 'flat' ? 1.1 : 2.3, Math.min(9.5, camera.position.z + e.deltaY * 0.003)); });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (!inMenu && e.touches.length === 2) {
    isDragging = false;
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    if (pinchDist > 0) camera.position.z = Math.max(viewMode === 'flat' ? 1.1 : 2.3, Math.min(9.5, camera.position.z - (d - pinchDist) * 0.01));
    pinchDist = d;
  }
}, { passive: true });
renderer.domElement.addEventListener('touchend', () => { pinchDist = 0; });
document.getElementById('close-panel').onclick = () => { playSfx('click'); selectedId = -1; redrawMap(); document.getElementById('prov-panel').style.display = 'none'; };

let speed = 1, tickAccum = 0;
function setSpeed(s, btnId) {
  playSfx('click'); speed = s;
  ['btn-pause', 'btn-s1', 'btn-s2', 'btn-s5'].forEach(id => document.getElementById(id).classList.remove('active'));
  document.getElementById(btnId).classList.add('active');
}
document.getElementById('btn-pause').onclick = () => setSpeed(0, 'btn-pause');
document.getElementById('btn-s1').onclick = () => setSpeed(1, 'btn-s1');
document.getElementById('btn-s2').onclick = () => setSpeed(2, 'btn-s2');
document.getElementById('btn-s5').onclick = () => setSpeed(5, 'btn-s5');

let frames = 0, lastFps = performance.now(), lastFrame = performance.now();
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(), dt = (now - lastFrame) / 1000; lastFrame = now;
  if (inMenu) globeGroup.rotation.y += dt * 0.16;
  else if (speed > 0) { tickAccum += dt * speed; if (tickAccum >= 0.4) { worker.postMessage({ type: 'tick' }); tickAccum = 0; } }
  renderer.render(scene, camera);
  frames++;
  if (now - lastFps >= 1000) { updateTopHud(frames); frames = 0; lastFps = now; }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
