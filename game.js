// ================== AŞAMA (STAGE) AYARLARI ==================
// Her aşama 4 yıl sürer (başlangıç yılı + 3). Tüm sayıları buradan değiştirebilirsin.
const ALL_TOOLS = ['solar', 'wind', 'hydro', 'battery', 'nuclear', 'tree', 'coal', 'clear'];

const toolNames = {
  solar: '☀️ Güneş', wind: '🌀 Rüzgar', hydro: '💧 Baraj', battery: '🔋 Batarya',
  nuclear: '☢️ Nükleer', tree: '🌳 Orman', coal: '🏭 Kömür', clear: '🗑️ Kaldır'
};

function buildTimeline(duration, startYear, demands, decisionIdxs) {
  return demands.map((d, k) => ({
    at: duration - Math.round(duration * (k + 1) / 4),
    year: startYear + k + 1,
    demand: d,
    decision: decisionIdxs[k] !== undefined ? decisionIdxs[k] : null
  }));
}

function makeStage(cfg) {
  cfg.endYear = cfg.startYear + 3;
  cfg.timeline = buildTimeline(cfg.duration, cfg.startYear, cfg.demands, cfg.decisions);
  return cfg;
}

const stages = [
  makeStage({
    cols: 5, duration: 150, startYear: 2026, startDemand: 10,
    demands: [20, 32, 44], decisions: [0, 1],
    tools: ['solar', 'wind', 'tree', 'coal', 'clear'],
    blackoutLimit: 35, eventInterval: 26, stormCo2: 70, breakSecs: 8, extraDemand: 10,
    co2Base: 0.4, co2Growth: 0.1, weatherCo2Mult: 0.5, coalCo2Mult: 0.4,
    doubleEvents: false, entryMoney: 0, entryCo2Relief: 0
  }),
  makeStage({
    cols: 6, duration: 160, startYear: 2030, startDemand: 56,
    demands: [66, 80, 95], decisions: [2, 3],
    tools: ALL_TOOLS,
    blackoutLimit: 28, eventInterval: 20, stormCo2: 60, breakSecs: 10, extraDemand: 16,
    co2Base: 1.0, co2Growth: 0.3, weatherCo2Mult: 1.0, coalCo2Mult: 1.0,
    doubleEvents: false, entryMoney: 100, entryCo2Relief: 8,
    extraNotes: ['🌡️ CO₂ artık kendiliğinden yükseliyor: Orman ve Batarya önemli!']
  }),
  makeStage({
    cols: 7, duration: 170, startYear: 2034, startDemand: 110,
    demands: [125, 142, 160], decisions: [4, 5],
    tools: ALL_TOOLS,
    blackoutLimit: 24, eventInterval: 16, stormCo2: 55, breakSecs: 12, extraDemand: 22,
    co2Base: 1.5, co2Growth: 0.35, weatherCo2Mult: 1.1, coalCo2Mult: 1.1,
    doubleEvents: false, entryMoney: 130, entryCo2Relief: 10,
    extraNotes: ['🔥 Kömür ve sıcak dalgaları daha fazla CO₂ üretiyor']
  }),
  makeStage({
    cols: 8, duration: 180, startYear: 2038, startDemand: 180,
    demands: [200, 225, 250], decisions: [6, 7],
    tools: ALL_TOOLS,
    blackoutLimit: 20, eventInterval: 12, stormCo2: 50, breakSecs: 14, extraDemand: 30,
    co2Base: 2.0, co2Growth: 0.4, weatherCo2Mult: 1.2, coalCo2Mult: 1.2,
    doubleEvents: true, entryMoney: 160, entryCo2Relief: 12,
    extraNotes: ['🎲 Olaylar bazen ikili geliyor!', '💀 Son aşama: hata affetmez']
  })
];

let stageIndex = 0;
let stage = stages[0];

let cols = stage.cols;
let size = cols * cols;
let cells = Array(size).fill(null);
let levels = Array(size).fill(1);
let toxicTimers = Array(size).fill(0);
let brokenTimers = Array(size).fill(0);
let warmTimers = Array(size).fill(0);
let cellEls = [];

const WARM = { hydro: 6, nuclear: 12, tree: 15 };
let storage = 0;
let pendingEvent = null;
const eventLabels = { broken: '🔧 Arıza', demand: '🥵 Klima Yükü', dust: '🏜️ Toz Fırtınası' };

let selectedTool = 'solar';
let selectedCost = 30;
let money = 80;
let co2 = 15;
let score = 0;
let demand = stage.startDemand;
let extraDemand = 0;
let extraDemandTimer = 0;
let dustTimer = 0;
let blackoutSecs = 0;
let blackoutLimit = stage.blackoutLimit;
let timeLeft = stage.duration;
let currentYear = stage.startYear;
let gameStarted = false;
let paused = false;
let decisionOpen = false;
let muted = false;
let gameOver = false;
let cleanBonus = 0;
let stormCooldown = 13;
let eventCooldown = stage.eventInterval;
let smogAlertShown = false;
let builtCoal = 0, builtTree = 0, builtClean = 0;
let alertTimer = null;

function graceOver() {
  return stage.duration - timeLeft > 15;
}

let bestScore = 0;
try {
  bestScore = Number(localStorage.getItem('ecobalance_highscore') || 0);
} catch (e) {}

if (bestScore > 0) {
  document.getElementById('highScoreStart').textContent = `🏆 En Yüksek Skorun: ${bestScore}`;
}

const toolDescriptions = {
  solar: '☀️ Güneş: temiz enerji. Güneşte çok, bulutta az üretir. Yan yana kurulunca birbirini güçlendirir.',
  wind: '🌀 Rüzgar: temiz enerji. Rüzgarlı havada çok üretir, fırtınada durur. Aralıklı kur.',
  hydro: '💧 Baraj: istikrarlı temiz enerji. Kurulumu biraz sürer; yanındaki ağaç ve nükleeri serin tutar.',
  battery: '🔋 Batarya: fazla enerjiyi saklar, açıkta kalınca verir. Olaylardan önce dolsun.',
  nuclear: '☢️ Nükleer: çok güçlü, karbonsuz enerji. Isınması uzun sürer, dikkat ister.',
  tree: '🌳 Orman: havadaki CO₂\'yi emer ve doğayı korur. Büyümesi zaman alır, erken dik!',
  coal: '🏭 Kömür: anında enerji ama havayı ve toprağı kirletir. Sadece acil durumda.',
  clear: '🗑️ Kaldır: yapıyı temizler (kömür alanı bir süre zehirli kalır).'
};
document.getElementById('toolDesc').textContent = toolDescriptions.solar;

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playTone(freq, duration = 0.08, type = 'sine') {
  if (muted) return;
  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {}
}

const weathers = [
  { name: '☀️ Güneşli: güneş güçlü', short: '☀️ Güneşli', solarMult: 1.7, windMult: 0.8, hydroMult: 1.0, nuclearMult: 1.0, treeMult: 1.0, co2Add: 0.2, crisis: false },
  { name: '🌀 Rüzgarlı: rüzgar güçlü', short: '🌀 Rüzgarlı', solarMult: 0.8, windMult: 1.8, hydroMult: 1.0, nuclearMult: 1.0, treeMult: 1.0, co2Add: 0.2, crisis: false },
  { name: '☁️ Bulutlu: güneş zayıf', short: '☁️ Bulutlu', solarMult: 0.45, windMult: 1.0, hydroMult: 1.0, nuclearMult: 1.0, treeMult: 1.0, co2Add: 0.3, crisis: false },
  { name: '⛈️ Fırtına: rüzgar durur', short: '⛈️ Fırtına', solarMult: 0.4, windMult: 0.2, hydroMult: 1.35, nuclearMult: 1.0, treeMult: 1.0, co2Add: 0.2, crisis: false },
  { name: '🔥 Sıcak dalgası: CO₂ artar', short: '🔥 Sıcak Dalgası', solarMult: 1.2, windMult: 0.6, hydroMult: 0.8, nuclearMult: 0.7, treeMult: 0.5, co2Add: 2.3, crisis: true }
];
let currentWeather = weathers[0];
let nextWeather = weathers[1];

const decisions = [
  { title: '📜 İklim Yasası', desc: 'Şehir büyüyor!', choices: [
    { text: '🌳 Yeşil Şehir Teşviki (Bütçe +60, CO₂ -6%)', run: () => { money += 60; co2 = Math.max(0, co2 - 6); } },
    { text: '🏭 Sanayi Genişlemesi (Bütçe +120, CO₂ +8%)', run: () => { money += 120; co2 = Math.min(99, co2 + 8); } }
  ]},
  { title: '🔋 Teknoloji Yatırımı', desc: 'Stratejini seç.', choices: [
    { text: '⚡ Temiz Şebeke (Güneş/Rüzgar/Baraj +%25)', run: () => { cleanBonus += 0.25; } },
    { text: '💰 Uluslararası Hibe (Bütçe +100, CO₂ -6%)', run: () => { money += 100; co2 = Math.max(0, co2 - 6); } }
  ]},
  { title: '🏗️ Enerji Dönüşümü', desc: 'Büyük ağ, büyük sorumluluk.', choices: [
    { text: '🌲 Dev Ağaçlandırma (CO₂ -14%, Bütçe +40)', run: () => { co2 = Math.max(0, co2 - 14); money += 40; } },
    { text: '💶 Acil Kriz Fonu (Bütçe +140, CO₂ -4%)', run: () => { money += 140; co2 = Math.max(0, co2 - 4); } }
  ]},
  { title: '⚡ Şebeke Sınavı', desc: 'Aşamanın son virajı başlıyor!', choices: [
    { text: '🔋 Akıllı Depolama (Temiz enerji +%20, Bütçe +50)', run: () => { cleanBonus += 0.20; money += 50; } },
    { text: '🌪️ Fırtına Kalkanı (CO₂ -12%, Bütçe +70)', run: () => { co2 = Math.max(0, co2 - 12); money += 70; } }
  ]},
  { title: '🌍 Küresel Zirve', desc: 'Dünya seni izliyor. Kararın ne?', choices: [
    { text: '🌿 Karbon Sıfırlama (CO₂ -18%)', run: () => { co2 = Math.max(0, co2 - 18); } },
    { text: '🏦 Kurtarma Paketi (Bütçe +160, CO₂ -7%)', run: () => { money += 160; co2 = Math.max(0, co2 - 7); } }
  ]},
  { title: '🤝 Yeşil Mutabakat', desc: 'Şebeke dev boyutlara ulaştı.', choices: [
    { text: '☀️ Temiz Enerji Paketi (Temiz enerji +%15, Bütçe +60)', run: () => { cleanBonus += 0.15; money += 60; } },
    { text: '🌱 Karbon Vergisi Geliri (CO₂ -10%, Bütçe +90)', run: () => { co2 = Math.max(0, co2 - 10); money += 90; } }
  ]},
  { title: '🏙️ Mega Şebeke Yatırımı', desc: 'Son aşamaya hoş geldin!', choices: [
    { text: '💰 Sanayi Atağı (Bütçe +150, CO₂ +10%)', run: () => { money += 150; co2 = Math.min(99, co2 + 10); } },
    { text: '🛡️ Güvenli Yol (Bütçe +70, CO₂ -10%)', run: () => { money += 70; co2 = Math.max(0, co2 - 10); } }
  ]},
  { title: '🚨 Son Sınav', desc: 'Hedefe çok az kaldı. Son hamle!', choices: [
    { text: '🌍 Küresel Temizlik (CO₂ -20%)', run: () => { co2 = Math.max(0, co2 - 20); } },
    { text: '⚡ Süper Şebeke (Temiz enerji +%30, Bütçe +100)', run: () => { cleanBonus += 0.30; money += 100; } }
  ]}
];

const icons = { solar: '☀️', wind: '🌀', hydro: '💧', battery: '🔋', nuclear: '☢️', tree: '🌳', coal: '🏭' };
const gridEl = document.getElementById('grid');

function buildGrid() {
  gridEl.innerHTML = '';
  cellEls = [];
  gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  const maxGridPx = cols <= 5 ? 420 : cols === 6 ? 460 : cols === 7 ? 500 : 540;
  gridEl.style.width = `min(95vw, ${maxGridPx}px)`;
  for (let i = 0; i < size; i++) {
    const div = document.createElement('div');
    div.className = 'cell';
    div.onclick = () => place(i, div);
    gridEl.appendChild(div);
    cellEls.push(div);
  }
}
buildGrid();

function applyToolLock(highlightNew = false, prevTools = []) {
  document.querySelectorAll('button.tool').forEach(btn => {
    const t = btn.dataset.tool;
    const allowed = stage.tools.includes(t);
    btn.classList.toggle('locked', !allowed);
    btn.classList.remove('new-tool');
    if (highlightNew && allowed && !prevTools.includes(t)) btn.classList.add('new-tool');
  });
}
applyToolLock();

function updateStageUI() {
  document.getElementById('stageBadge').textContent = `Aşama ${stageIndex + 1}/${stages.length} · ${cols}×${cols}`;
  document.getElementById('subtitle').textContent = `Şehir talebini karşıla, CO₂ %100 olmadan ${stage.endYear}'a ulaş!`;
  document.getElementById('hint').innerHTML = `⚠️ <b>${cols}×${cols} Ağ:</b> Aynı yapıya tekrar tıkla → ⭐ Lv2. Kömür kaldırılınca 15 sn zehirlenir!`;
}

function startGame() {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  document.getElementById('startOverlay').classList.remove('show');
  if (gameStarted) {
    paused = false;
    document.getElementById('pauseBtn').textContent = '⏸️';
    return;
  }
  gameStarted = true;
  playTone(523, 0.15, 'triangle');
  updateStageUI();
  updateToolButtons();
  updateHUD(calcStats().energyRate);
  showAlert(`🏙️ 1. Aşama: ${cols}×${cols} ağ · hedef ${stage.endYear}! Açık yapılar: ☀️ 🌀 🌳 🏭 🗑️`, true);
}

function togglePause() {
  if (!gameStarted || gameOver || decisionOpen) return;
  paused = !paused;
  document.getElementById('pauseBtn').textContent = paused ? '▶️' : '⏸️';
  if (document.activeElement) document.activeElement.blur();
}

function toggleMute() {
  muted = !muted;
  document.getElementById('muteBtn').textContent = muted ? '🔇' : '🔊';
  if (document.activeElement) document.activeElement.blur();
}

function selectTool(tool, cost, btn) {
  if (!stage.tools.includes(tool)) return;
  selectedTool = tool;
  selectedCost = cost;
  document.querySelectorAll('button.tool').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('toolDesc').textContent = toolDescriptions[tool];
  playTone(330, 0.05);
}

document.addEventListener('keydown', (e) => {
  if (document.getElementById('startOverlay').classList.contains('show')) {
    e.stopPropagation();
    return;
  }
  if (!gameStarted || gameOver) return;
  if (e.code === 'Space') { e.preventDefault(); togglePause(); return; }
  const map = { '1': 'solar', '2': 'wind', '3': 'hydro', '4': 'battery', '5': 'nuclear', '6': 'tree', '7': 'coal', '8': 'clear' };
  const tool = map[e.key];
  if (tool && stage.tools.includes(tool)) {
    const btn = document.getElementById(`btn-${tool}`);
    if (btn && !btn.disabled) selectTool(tool, Number(btn.dataset.cost), btn);
  }
});

function updateToolButtons() {
  document.querySelectorAll('button.tool').forEach(btn => {
    const cost = Number(btn.dataset.cost);
    btn.disabled = cost > money;
  });
}

function showAlert(msg, isStage = false) {
  const b = document.getElementById('alertBanner');
  b.textContent = msg;
  b.classList.toggle('stage', isStage);
  b.classList.add('show');
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => b.classList.remove('show'), isStage ? 5500 : 4000);
}

function showFloater(el, text, color) {
  const span = document.createElement('span');
  span.className = 'floater';
  span.style.color = color;
  span.textContent = text;
  el.appendChild(span);
  setTimeout(() => span.remove(), 1000);
}

function getNeighbors(i) {
  const r = Math.floor(i / cols), c = i % cols;
  const res = [];
  if (r > 0) res.push(i - cols);
  if (r < cols - 1) res.push(i + cols);
  if (c > 0) res.push(i - 1);
  if (c < cols - 1) res.push(i + 1);
  return res;
}

function renderCell(i) {
  const el = cellEls[i];
  const c = cells[i];
  if (toxicTimers[i] > 0) {
    el.className = 'cell toxic';
    el.innerHTML = `<span>☠️</span><span class="timer-tag">${toxicTimers[i]}s</span>`;
    return;
  }
  if (!c) {
    el.className = 'cell';
    el.innerHTML = '';
    return;
  }
  el.className = 'cell ' + c + (levels[i] === 2 ? ' lvl2' : '') + (brokenTimers[i] > 0 ? ' broken' : '');
  el.innerHTML = `<span class="icon">${icons[c]}</span>` +
    (levels[i] === 2 ? '<span class="lvl-badge">⭐2</span>' : '') +
    (brokenTimers[i] > 0 ? `<span class="broken-tag">🔧${brokenTimers[i]}s</span>` : '') +
    (warmTimers[i] > 0 ? `<span class="warm-tag">${c === 'tree' ? '🌱' : '⏳'}${warmTimers[i]}s</span>` : '');
}

function refreshSynergies() {
  for (let i = 0; i < size; i++) {
    const el = cellEls[i];
    el.classList.remove('synergy', 'weak');
    if (toxicTimers[i] > 0 || brokenTimers[i] > 0) continue;
    const n = getNeighbors(i).map(idx => cells[idx]);
    if (cells[i] === 'tree' && n.includes('coal')) el.classList.add('weak');
    if (cells[i] === 'solar' && (n.includes('solar') || n.includes('battery'))) el.classList.add('synergy');
  }
}

function triggerNuclearMeltdown(idx) {
  co2 = Math.min(100, co2 + 16);
  const targets = [idx, ...getNeighbors(idx)];
  targets.forEach(t => {
    cells[t] = null;
    levels[t] = 1;
    brokenTimers[t] = 0;
    warmTimers[t] = 0;
    toxicTimers[t] = 18;
    renderCell(t);
  });
  document.body.classList.remove('shake');
  void document.body.offsetWidth;
  document.body.classList.add('shake');
  playTone(100, 0.5, 'sawtooth');
  showAlert('☢️ Nükleer Sızıntı! Çevre 18 sn zehirlendi ve CO₂ +16%!');
  refreshSynergies();
}

function place(i, el) {
  if (!gameStarted || paused || decisionOpen || gameOver) return;
  if (!stage.tools.includes(selectedTool)) return;

  if (toxicTimers[i] > 0) {
    playTone(150, 0.08, 'sawtooth');
    showFloater(el, '☠️ Zehirli!', '#fde047');
    return;
  }

  if (selectedTool === 'clear') {
    if (cells[i] !== null) {
      const wasCoal = cells[i] === 'coal';
      const wasNuclear = cells[i] === 'nuclear';
      cells[i] = null;
      levels[i] = 1;
      brokenTimers[i] = 0;
      warmTimers[i] = 0;
      if (wasCoal) toxicTimers[i] = 15;
      if (wasNuclear) toxicTimers[i] = 10;
      renderCell(i);
      if (wasCoal) showFloater(el, '☠️ Toprak Kirlendi!', '#b91c1c');
      playTone(220, 0.08, 'sawtooth');
      refreshSynergies();
    }
    return;
  }

  if (cells[i] === 'coal' && selectedTool !== 'coal') {
    playTone(150, 0.08, 'sawtooth');
    showFloater(el, '🗑️ Önce Kaldır!', '#b91c1c');
    return;
  }

  if (money < selectedCost) {
    playTone(160, 0.08, 'sawtooth');
    return;
  }

  if (cells[i] === selectedTool) {
    if (levels[i] >= 2) return;
    money -= selectedCost;
    levels[i] = 2;
    playTone(720, 0.14, 'triangle');
    renderCell(i);
    showFloater(el, '⭐ Lv.2!', '#d97706');
    refreshSynergies();
    updateHUD(calcStats().energyRate);
    return;
  }

  money -= selectedCost;
  cells[i] = selectedTool;
  levels[i] = 1;
  brokenTimers[i] = 0;
  warmTimers[i] = WARM[selectedTool] || 0;
  renderCell(i);
  playTone(selectedTool === 'coal' ? 200 : 580, 0.1, 'triangle');

  if (selectedTool === 'coal') builtCoal++;
  if (selectedTool === 'tree') builtTree++;
  if (['solar', 'wind', 'hydro', 'nuclear'].includes(selectedTool)) builtClean++;

  const msg = selectedTool === 'tree' ? '🌱15s'
    : selectedTool === 'coal' ? '+6.2⚡'
    : selectedTool === 'nuclear' ? '⏳12s'
    : selectedTool === 'hydro' ? '⏳6s'
    : selectedTool === 'battery' ? '+20%🔋'
    : '+Temiz';
  showFloater(el, msg, selectedTool === 'coal' ? '#b91c1c' : '#047857');
  refreshSynergies();
  updateHUD(calcStats().energyRate);
}

function calcStats() {
  let energyRate = 0;
  let co2Delta = stage.co2Base + stage.co2Growth * (currentYear - stage.startYear) + currentWeather.co2Add * stage.weatherCo2Mult;
  const smogPenalty = co2 >= 70 ? 0.78 : 1.0;
  const dustPenalty = dustTimer > 0 ? 0.7 : 1.0;
  let batteryCount = 0, storageCap = 0, coalCount = 0, nuclearCount = 0;

  for (let i = 0; i < size; i++) {
    const c = cells[i];
    if (!c || brokenTimers[i] > 0) continue;
    const warm = warmTimers[i] > 0;
    const mult = levels[i] === 2 ? 1.75 : 1.0;
    const neighborIds = getNeighbors(i);
    const n = neighborIds.map(idx => cells[idx]);
    const hasBattery = n.some((nb, k) => nb === 'battery' && brokenTimers[neighborIds[k]] === 0);
    const batMult = hasBattery ? 1.2 : 1.0;
    const coolWater = n.includes('hydro');

    if (c === 'battery') { batteryCount++; storageCap += 30 * mult; co2Delta -= 0.25 * mult; }
    if (c === 'solar') {
      const adj = n.filter(x => x === 'solar').length;
      energyRate += 2.6 * mult * batMult * currentWeather.solarMult * (1 + cleanBonus) * (1 + 0.12 * adj) * smogPenalty * dustPenalty;
    }
    if (c === 'wind') {
      const adjW = n.filter(x => x === 'wind').length;
      energyRate += 3.2 * mult * batMult * currentWeather.windMult * (1 + cleanBonus) * Math.max(0.55, 1 - 0.15 * adjW);
    }
    if (c === 'hydro' && !warm) energyRate += 5.8 * mult * batMult * currentWeather.hydroMult * (1 + cleanBonus);
    if (c === 'nuclear' && !warm) {
      nuclearCount++;
      energyRate += 14.5 * mult * batMult * (coolWater ? 1.0 : currentWeather.nuclearMult);
      co2Delta += 0.35 * mult;
    }
    if (c === 'coal') { coalCount++; energyRate += 6.2 * mult; co2Delta += 2.6 * (levels[i] === 2 ? 1.5 : 1.0) * stage.coalCo2Mult; }
    if (c === 'tree') {
      const syn = n.includes('coal') ? 0.5 : 1.0;
      co2Delta -= 1.8 * mult * syn * (coolWater ? 1.0 : currentWeather.treeMult) * (warm ? 0.25 : 1.0);
    }
  }
  return { energyRate, co2Delta, batteryCount, storageCap, coalCount, nuclearCount };
}

function pickNextWeather() {
  return Math.random() < Math.min(0.7, co2 / 125) ? weathers[4] : weathers[Math.floor(Math.random() * 4)];
}

function rollEventType() {
  const filled = cells.filter((v, i) => v && brokenTimers[i] === 0).length;
  const r = Math.random();
  if (r < 0.34 && filled > 0) return 'broken';
  return r < 0.68 ? 'demand' : 'dust';
}

function announceEvent(type) {
  if (type === 'broken') showAlert('⚠️ 5 sn sonra bir tesis arızalanacak! Yedek kapasite bulundur.');
  else if (type === 'demand') showAlert(`⚠️ 5 sn sonra Klima Yükü (+${stage.extraDemand})! Bataryayı doldur / yedek kur.`);
  else showAlert('⚠️ 5 sn sonra Toz Fırtınası! Güneşe fazla güvenme.');
  playTone(300, 0.15, 'square');
}

function runEvent(type) {
  const filled = cells.map((v, i) => (v && brokenTimers[i] === 0) ? i : -1).filter(i => i >= 0);
  if (type === 'broken' && filled.length > 0) {
    const victim = filled[Math.floor(Math.random() * filled.length)];
    brokenTimers[victim] = stage.breakSecs;
    renderCell(victim);
    playTone(170, 0.25, 'sawtooth');
    showAlert(`🔧 Teknik Arıza! Bir tesis ${stage.breakSecs} sn devre dışı.`);
  } else if (type === 'demand') {
    extraDemand = stage.extraDemand;
    extraDemandTimer = 12;
    playTone(210, 0.2, 'sawtooth');
    showAlert(`🥵 Klima Yükü! 12 sn boyunca +${extraDemand} enerji talebi!`);
  } else {
    dustTimer = 11;
    playTone(190, 0.2, 'sawtooth');
    showAlert('🏜️ Toz Fırtınası! Güneş panelleri 11 sn -%30.');
  }
}

function updateHUD(energyRate) {
  const totalDemand = demand + extraDemand;
  const st = calcStats();
  const reserve = Math.min(storage, 12 * st.batteryCount);
  document.getElementById('money').textContent = Math.floor(money);
  document.getElementById('energy').textContent = energyRate.toFixed(1);
  document.getElementById('demand').textContent = totalDemand;
  document.getElementById('energyStat').classList.toggle('bad', energyRate < totalDemand);
  document.body.classList.toggle('blackout', energyRate + reserve < totalDemand && graceOver());

  const hasBat = stage.tools.includes('battery');
  document.getElementById('storageStat').style.display = hasBat ? '' : 'none';
  document.getElementById('storage').textContent = Math.floor(storage);
  document.getElementById('storageCap').textContent = Math.floor(st.storageCap);

  const evEl = document.getElementById('eventStat');
  evEl.textContent = pendingEvent ? `⚠️ ${eventLabels[pendingEvent]} ${eventCooldown}s` : '🎲 Sakin';
  evEl.classList.toggle('bad', !!pendingEvent);

  const d = st.co2Delta;
  document.getElementById('co2Text').textContent = `${Math.round(co2)}% ${d > 0.05 ? '🔺' : d < -0.05 ? '🔻' : '➖'}`;
  document.getElementById('co2Bar').style.width = Math.min(100, Math.max(0, co2)) + '%';
  document.getElementById('co2Bar').style.background = co2 < 50 ? '#22c55e' : co2 < 70 ? '#f59e0b' : '#ef4444';
  document.getElementById('time').textContent = timeLeft;
  document.getElementById('score').textContent = Math.floor(score);
  document.getElementById('yearBadge').textContent = currentYear;
  document.getElementById('forecast').textContent = `Sıradaki: ${nextWeather.short}`;

  document.body.classList.toggle('warn', co2 >= 50 && co2 < 72);
  document.body.classList.toggle('polluted', co2 >= 72);
  document.getElementById('smogLayer').style.opacity = Math.max(0, (co2 - 35) / 65);
  updateToolButtons();
}

function openDecision(idx, year, newDemand) {
  decisionOpen = true;
  const d = decisions[idx];
  document.getElementById('decTitle').textContent = `${year} ${d.title}`;
  document.getElementById('decDesc').textContent = `Yeni enerji talebi: ${newDemand}/s. ${d.desc}`;
  const box = document.getElementById('decChoices');
  box.innerHTML = '';
  d.choices.forEach(ch => {
    const btn = document.createElement('button');
    btn.className = 'btn-choice';
    btn.textContent = ch.text;
    btn.onclick = () => {
      ch.run();
      document.getElementById('decisionOverlay').classList.remove('show');
      decisionOpen = false;
      playTone(660, 0.14, 'triangle');
      updateHUD(calcStats().energyRate);
    };
    box.appendChild(btn);
  });
  document.getElementById('decisionOverlay').classList.add('show');
}

function openStageTransition() {
  decisionOpen = true;
  const next = stages[stageIndex + 1];
  const lastDemand = next.demands[next.demands.length - 1];
  const newTools = next.tools.filter(t => !stage.tools.includes(t));

  document.getElementById('stageTitle').textContent = `🎉 ${stageIndex + 1}. Aşama Tamamlandı!`;
  document.getElementById('stageDesc').textContent = `${stage.endYear} yılına ulaştın! ${next.startYear} yılında ${next.cols}×${next.cols} ağda yeni bir sınav başlıyor.`;
  document.getElementById('stageReward').textContent = `🎁 Ödül: Bütçe +${next.entryMoney} · CO₂ -${next.entryCo2Relief}%`;

  const lines = [
    `🔲 Ağ ${cols}×${cols} → ${next.cols}×${next.cols}: şehrin korunur, ${next.cols * next.cols - size} yeni hücre açıldı`,
    ...(newTools.length ? [`🔓 Yeni yapılar: ${newTools.map(t => toolNames[t]).join(', ')}`] : []),
    `📈 Talep ${next.startDemand}/s ile başlıyor ve ${lastDemand}/s'ye çıkıyor`,
    `🎲 Olaylar her ${next.eventInterval} sn · arıza ${next.breakSecs} sn sürer · klima yükü +${next.extraDemand}`,
    `🌪️ CO₂ %${next.stormCo2} üstünde iklim fırtınaları başlıyor`,
    `⚡ Blackout limiti ${stage.blackoutLimit} sn → ${next.blackoutLimit} sn`,
    ...(next.extraNotes || [])
  ];

  document.getElementById('stageList').innerHTML = '<div><b>🚨 Yeni zorluklar:</b></div>' + lines.map(t => `<div>${t}</div>`).join('');
  document.getElementById('stageBtn').textContent = `${stageIndex + 2}. Aşamaya Geç 🚀`;
  document.getElementById('stageOverlay').classList.add('show');
  playTone(784, 0.3, 'triangle');
  setTimeout(() => playTone(988, 0.3, 'triangle'), 180);
  showAlert(`🚀 Yeni aşama: ${next.cols}×${next.cols} ağ ve yeni zorluklar!`, true);
}

function beginNextStage() {
  const oldCols = cols, oldCells = cells, oldLevels = levels, oldWarm = warmTimers, prevTools = stage.tools;
  stageIndex++;
  stage = stages[stageIndex];
  cols = stage.cols;
  size = cols * cols;

  cells = Array(size).fill(null);
  levels = Array(size).fill(1);
  toxicTimers = Array(size).fill(0);
  brokenTimers = Array(size).fill(0);
  warmTimers = Array(size).fill(0);
  pendingEvent = null;

  for (let r = 0; r < oldCols; r++) {
    for (let c = 0; c < oldCols; c++) {
      cells[r * cols + c] = oldCells[r * oldCols + c];
      levels[r * cols + c] = oldLevels[r * oldCols + c];
      warmTimers[r * cols + c] = oldWarm[r * oldCols + c];
    }
  }

  buildGrid();
  for (let i = 0; i < size; i++) {
    renderCell(i);
    const r = Math.floor(i / cols), c = i % cols;
    if (r >= oldCols || c >= oldCols) cellEls[i].classList.add('new-area');
  }

  timeLeft = stage.duration;
  currentYear = stage.startYear;
  demand = stage.startDemand;
  blackoutLimit = stage.blackoutLimit;
  blackoutSecs = 0;
  extraDemand = 0;
  extraDemandTimer = 0;
  dustTimer = 0;
  stormCooldown = 13;
  eventCooldown = stage.eventInterval;
  money += stage.entryMoney || 0;
  co2 = Math.max(0, co2 - (stage.entryCo2Relief || 0));

  applyToolLock(true, prevTools);
  document.getElementById('stageOverlay').classList.remove('show');
  decisionOpen = false;
  updateStageUI();
  refreshSynergies();
  updateHUD(calcStats().energyRate);
  playTone(660, 0.14, 'triangle');

  const newTools = stage.tools.filter(t => !prevTools.includes(t));
  const toolMsg = newTools.length ? ` · 🔓 ${newTools.map(t => toolNames[t].split(' ')[0]).join(' ')}` : '';
  showAlert(`🏙️ ${stageIndex + 1}. Aşama: ${cols}×${cols} ağ · hedef ${stage.endYear}${toolMsg}`, true);
}

const ECO_TIPS = [
  'Ağaçlar havadaki CO₂\'yi emer, gölge sağlar ve birçok canlıya yuva olur.',
  'Kullanmadığın cihazları kapatmak ve lambaları söndürmek enerji tasarrufu sağlar.',
  'Kısa mesafeleri yürüyerek veya bisikletle gitmek havayı temiz tutar.',
  'Geri dönüşüm, yeni hammadde ihtiyacını ve çöp miktarını azaltır.',
  'Güneş ve rüzgar enerjisi yakıt yakmadan elektrik üretir.',
  'İhtiyacın kadar tüketmek, doğaya yapabileceğin en kolay iyiliklerden biridir.'
];

function endGame(title, rank, msg) {
  gameOver = true;
  document.getElementById('pauseBtn').textContent = '⏸️';
  const finalScore = Math.floor(score);
  if (finalScore > bestScore) {
    bestScore = finalScore;
    try { localStorage.setItem('ecobalance_highscore', finalScore); } catch (e) {}
  }
  document.getElementById('endTitle').textContent = title;
  document.getElementById('endRank').textContent = `${rank}\nAşama: ${stageIndex + 1}/${stages.length} · Skor: ${finalScore} · Rekor: ${bestScore}`;
  document.getElementById('endMsg').textContent = msg;
  document.getElementById('endFact').textContent = '💡 Gerçek hayatta sen de yapabilirsin: ' + ECO_TIPS[Math.floor(Math.random() * ECO_TIPS.length)];
  document.getElementById('endOverlay').classList.add('show');
}

function retune(s, o) {
  Object.assign(s, o);
  s.timeline = buildTimeline(s.duration, s.startYear, s.demands, s.decisions);
}
retune(stages[0], { duration: 100, startDemand: 10, demands: [18, 28, 38], blackoutLimit: 32, eventInterval: 24, extraDemand: 9, entryMoney: 0 });
retune(stages[1], { duration: 120, startDemand: 48, demands: [60, 75, 92], blackoutLimit: 26, eventInterval: 19, extraDemand: 14, entryMoney: 75 });
retune(stages[2], { duration: 135, startDemand: 105, demands: [122, 140, 160], blackoutLimit: 22, eventInterval: 15, extraDemand: 20, entryMoney: 95 });
retune(stages[3], { duration: 150, startDemand: 175, demands: [198, 222, 250], blackoutLimit: 18, eventInterval: 12, extraDemand: 28, entryMoney: 115 });
demand = stages[0].startDemand;
blackoutLimit = stages[0].blackoutLimit;
eventCooldown = stages[0].eventInterval;
timeLeft = stages[0].duration;

const introPages = [
  { icon: '🌍', title: 'Neden Bu Oyun?', body: `<p>Hava, su, toprak ve ağaçlar hepimizin ortak evi.</p><p>Elektrik üretirken, ulaşırken ve alışveriş yaparken havaya <b>karbondioksit (CO₂)</b> karışır. Bu gaz Dünya'nın etrafında ısıyı hapseder; sonuç: sıcak dalgaları, kuraklık, seller ve fırtınalar.</p><p>İyi haber: doğru kararlar bu gidişatı değiştirebilir. Bu oyunda o kararları sen veriyorsun 💚</p>` },
  { icon: '🏙️', title: 'Görevin', body: `<p>Büyüyen bir şehrin enerji sorumlususun. Şehir büyüdükçe daha çok elektrik ister.</p><p>⚡ Işıklar sönmemeli. 🌡️ Hava da kirlenmemeli. İkisi arasında <b>denge</b> kurmalısın.</p><p>Karanlıkta kalmak da, doğayı yormak da seni kaybettirir.</p>` },
  { icon: '🌳', title: 'Doğa Senin Müttefikin', body: `<p>🌳 <b>Ağaçlar</b> havadaki CO₂'yi emer, gölge verir, toprağı tutar ve canlılara yuva olur. Büyümeleri zaman alır, o yüzden erken dik!</p><p>☀️ 🌀 💧 <b>Temiz enerji</b> yakıt yakmadan elektrik üretir ama havaya bağlıdır: çeşitlendir.</p><p>🔋 <b>Batarya</b> fazla enerjiyi saklar. 🏭 <b>Kömür</b> hızlıdır ama havayı ve toprağı kirletir.</p>` },
  { icon: '🎮', title: 'Nasıl Oynanır?', body: `<p>1️⃣ Alttan bir yapı seç.</p><p>2️⃣ Boş bir kareye dokun. Aynı yapıya tekrar dokunursan <b>güçlenir</b> ⭐</p><p>3️⃣ ⚡ Enerjiyi talebin üstünde, 🌡️ CO₂ çubuğunu yeşilde tut.</p><p>💡 İpucu: birkaç güneş ve rüzgar, bir de mutlaka ağaçlar. Olaylar önceden haber verilir. Zorlanırsan sorun değil, her denemede daha iyi olursun!</p>` }
];
let introIdx = 0;

function renderIntro() {
  const p = introPages[introIdx];
  document.getElementById('introPage').innerHTML = `<div class="intro-icon">${p.icon}</div><h2>${p.title}</h2><div class="intro-text">${p.body}</div>`;
  document.getElementById('introDots').innerHTML = introPages.map((_, i) => `<span class="${i === introIdx ? 'on' : ''}"></span>`).join('');
  document.getElementById('introPrev').style.visibility = introIdx === 0 ? 'hidden' : 'visible';
  document.getElementById('introNext').textContent = introIdx === introPages.length - 1 ? (gameStarted ? 'Devam Et ▶' : 'Oyuna Başla 🚀') : 'İleri ▶';
}
function introMove(d) {
  const n = introIdx + d;
  if (n < 0) return;
  if (n >= introPages.length) { startGame(); return; }
  introIdx = n;
  renderIntro();
}
function openHelp() {
  if (gameOver || decisionOpen) return;
  if (gameStarted) { paused = true; document.getElementById('pauseBtn').textContent = '▶️'; }
  introIdx = 0;
  renderIntro();
  document.getElementById('startOverlay').classList.add('show');
}
renderIntro();

setInterval(() => {
  if (!gameStarted || paused || decisionOpen || gameOver) return;
  currentWeather = nextWeather;
  nextWeather = pickNextWeather();
  const wb = document.getElementById('weather');
  wb.textContent = currentWeather.name;
  wb.classList.toggle('crisis', currentWeather.crisis);
  document.body.classList.toggle('windy', currentWeather.windMult >= 1.5);
  if (currentWeather.crisis) {
    playTone(180, 0.25, 'sawtooth');
    showAlert('🔥 Yüksek CO₂ nedeniyle sıcak dalgası oluştu!');
  }
}, 15000);

setInterval(() => {
  if (!gameStarted || paused || decisionOpen || gameOver) return;

  for (let i = 0; i < size; i++) {
    if (toxicTimers[i] > 0) { toxicTimers[i]--; renderCell(i); }
    if (warmTimers[i] > 0) { warmTimers[i]--; renderCell(i); }
    if (brokenTimers[i] > 0) { brokenTimers[i]--; renderCell(i); if (brokenTimers[i] === 0) refreshSynergies(); }
  }
  if (extraDemandTimer > 0) { extraDemandTimer--; if (extraDemandTimer === 0) extraDemand = 0; }
  if (dustTimer > 0) dustTimer--;

  const { energyRate, co2Delta, batteryCount, storageCap, coalCount, nuclearCount } = calcStats();
  const totalDemand = demand + extraDemand;
  storage = Math.min(storage, storageCap);

  const coalTax = co2 >= 40 ? coalCount * 0.5 : 0;
  money = Math.max(0, money + energyRate * 0.32 - coalTax - nuclearCount * 0.8);

  let supply = energyRate;
  if (supply < totalDemand) {
    const drawn = Math.min(storage, totalDemand - supply, 12 * batteryCount);
    supply += drawn;
    storage -= drawn;
  } else {
    storage = Math.min(storageCap, storage + Math.min(supply - totalDemand, 8 * batteryCount));
  }

  if (supply < totalDemand - 0.001) {
    if (graceOver()) blackoutSecs++;
    score = Math.max(0, score - 2.5);
    if (graceOver() && timeLeft % 5 === 0) showAlert(`⚡ Blackout! Enerji yetersiz (${blackoutSecs}/${blackoutLimit})`);
  } else {
    score += (supply - totalDemand) * 0.65 + (100 - co2) * 0.14;
  }

  co2 = Math.min(100, Math.max(0, co2 + co2Delta));
  timeLeft--;

  if (stage.duration - timeLeft >= 20) {
    eventCooldown--;
    if (eventCooldown === 5 && !pendingEvent) { pendingEvent = rollEventType(); announceEvent(pendingEvent); }
    if (eventCooldown <= 0) {
      eventCooldown = stage.eventInterval;
      runEvent(pendingEvent || rollEventType());
      pendingEvent = null;
      if (stage.doubleEvents && Math.random() < 0.5) runEvent(rollEventType());
    }
  }

  if (co2 >= 70 && !smogAlertShown) { smogAlertShown = true; showAlert('🌫️ Duman güneş panellerini %22 zayıflatıyor!'); }
  else if (co2 < 65) smogAlertShown = false;

  if (co2 >= stage.stormCo2) {
    stormCooldown--;
    if (stormCooldown <= 0) {
      stormCooldown = co2 >= 75 ? 8 : 13;
      const filled = cells.map((v, i) => v ? i : -1).filter(i => i >= 0);
      if (filled.length > 0) {
        const victim = filled[Math.floor(Math.random() * filled.length)];
        if (cells[victim] === 'nuclear') triggerNuclearMeltdown(victim);
        else {
          cells[victim] = null; levels[victim] = 1; brokenTimers[victim] = 0; warmTimers[victim] = 0;
          renderCell(victim);
          playTone(150, 0.3, 'sawtooth');
          showAlert('🌪️ İklim Fırtınası bir tesisi yok etti!');
          document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake');
          refreshSynergies();
        }
      }
    }
  }

  const warn = stage.timeline.find(e => e.at + 8 === timeLeft);
  if (warn) showAlert(`📈 Dikkat! Talep 8 sn sonra ${warn.demand}/s olacak!`);

  const ev = stage.timeline.find(e => e.at === timeLeft);
  if (ev) { currentYear = ev.year; demand = ev.demand; if (ev.decision !== null) openDecision(ev.decision, ev.year, ev.demand); }

  updateHUD(energyRate);

  if (blackoutSecs >= blackoutLimit) {
    playTone(120, 0.4, 'sawtooth');
    endGame('🌑 Şehir Karardı!', 'Rütbe: Karanlık Şehir', `Şehir çok uzun süre elektriksiz kaldı (${blackoutLimit} sn Blackout).`);
  } else if (co2 >= 100) {
    playTone(130, 0.4, 'sawtooth');
    endGame('💥 İklim Krizi!', 'Rütbe: Kriz Bölgesi', 'CO₂ %100 seviyesine ulaştı ve şehir yaşanmaz hale geldi.');
  } else if (timeLeft <= 0) {
    currentYear = stage.endYear;
    if (stageIndex < stages.length - 1) { updateHUD(energyRate); openStageTransition(); }
    else {
      playTone(784, 0.3, 'triangle');
      const rank = (co2 < 32 && blackoutSecs < 12) ? '🏆 İklim Kahramanı!' : co2 < 60 ? '🌿 Sürdürülebilir Şehir' : '⚠️ Sınırda Kurtuluş';
      endGame(`🎉 ${stage.endYear}'e Ulaştın!`, rank, `Final CO₂: %${Math.round(co2)} | Blackout: ${blackoutSecs}s | Kalan Bütçe: ${Math.floor(money)}`);
    }
  }
}, 1000);