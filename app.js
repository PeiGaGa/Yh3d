import { initializePresentationSync, publishPresentationState } from './presentation-sync.js';

const sections = [...document.querySelectorAll('[data-screen]')];
const app = document.querySelector('#app');
const navItems = [...document.querySelectorAll('[data-nav-target]')];
const dialog = document.querySelector('.detail-dialog');
const dialogTitle = document.querySelector('[data-dialog-title]');
const dialogQuote = document.querySelector('[data-dialog-quote]');
const dialogBody = document.querySelector('[data-dialog-body]');
const dialogImage = document.querySelector('[data-dialog-image]');
const dialogKicker = document.querySelector('[data-dialog-kicker]');
const dialogDots = document.querySelector('.dialog-dots');
const auditPanel = document.querySelector('[data-audit-panel]');
const auditStars = document.querySelector('[data-audit-stars]');
const raceButton = document.querySelector('[data-action="freshness"]');
const raceScreen = document.querySelector('[data-screen="freshness"]');
const blueprintCards = document.querySelector('.blueprint-cards');
const blueprintTrigger = document.querySelector('[data-action="blueprint"]');
const chinaScreen = document.querySelector('[data-screen="china"]');
const freshnessDesignSize = Object.freeze({ width: 1920, height: 1080 });
const journeyDesignSize = Object.freeze({ width: 2048, height: 1024 });
let raceFlightTimers = [];

const order = ['home', 'origin-intro', 'origin-map', 'system-intro', 'system', 'audit-intro', 'audit', 'future-intro', 'freshness', 'journey', 'china'];
const mapDialogOrder = ['faroe', 'norway', 'inland', 'ras', 'offshore', 'chile'];
const systemDialogOrder = ['sea-cage', 'fresh-cage', 'land-ras', 'ship'];
const auditTechnologyOrder = ['sea', 'fresh', 'land', 'ship'];
const journeyOrder = ['egg', 'grow', 'smolt', 'vessel', 'harvest', 'distribution'];
const state = {
  section: 'home',
  dialog: null,
  mapDialogIndex: -1,
  systemDialogIndex: -1,
  auditTechnology: 'sea',
  auditDimension: 'disease',
  journey: 'egg',
  blueprintOpen: false,
  freshness: { active: false, runId: 0, startedAt: 0 },
  trigger: null,
};

const dialogs = {
  faroe: { title: '法罗群岛', quote: '“向天然借一片海”', image: 'image/faroeIslands.jpg', body: '海水冰冷清澈、温度常年稳定，峡湾地形提供天然避风港，水体交换良好。但地处偏远北大西洋，风暴频繁，冬季日照极短，网箱作业受恶劣海况影响大。' },
  norway: { title: '挪威峡湾', quote: '“向天然借一片海”', image: 'image/norwegianFjord.jpg', body: '寒暖流交汇带来富氧海水，冬季不封冻，水流湍急且水温偏低。但峡湾水体相对封闭，海水自净能力有限，高密度养殖区易出现底层有机物堆积和局部富营养化。' },
  chile: { title: '智利', quote: '“向天然借一片海”', image: 'image/chileFarm.jpg', body: '受秘鲁寒流影响海水冷凉，南部峡湾水域开阔、水质纯净。但厄尔尼诺现象常导致海水异常升温，且部分养殖区受赤潮频发威胁，严重时可致大面积死亡。' },
  inland: { title: '中国内陆冷水', quote: '“借高原一湖冷水，育一片鳟”', image: 'image/inlandColdwater.jpg', body: '利用高原独特的冷水资源，在湖泊、水库中进行 HDPE 网箱养殖，主要养殖虹鳟。' },
  ras: { title: '陆基循环水养殖场', quote: '“在车间里，精确复制海洋”', image: 'image/landBasedRasFarm.jpg', body: '在沿海或内陆建设大型工厂，通过循环水养殖系统，人工控制水温、水质，不受外部海域自然条件制约。' },
  offshore: { title: '中国深远海', quote: '“驶向深蓝，耕海牧渔”', image: 'image/chinaOffshoreFarmShip.jpg', body: '黄海冷水团夏季底层水温稳定在 10℃ 以下，可解决三文鱼养殖的度夏问题；海域开阔、水深超 40 米，水质洁净，远离近岸污染。' },
  'sea-cage': { title: '传统海水网箱', dots: 3, image: 'image/traditionalSeaCage.png', body: '开放式网箱结构，与外部水体直接交换，受风浪、赤潮、病原影响大。' },
  'fresh-cage': { title: '淡水网箱系统', dots: 3, image: 'image/freshwaterCageSystem.png', body: '环保型网箱材料、智能投饵系统。依赖高原冷水湖泊，水体交换慢，养殖体量受限，易滋生病害；且夏季表层水温可能升高，影响存活。' },
  'land-ras': { title: '陆基循环水系统', dots: 4, image: 'image/landBasedRasSystem.png', body: '在沿海或内陆建设大型工厂，通过循环水养殖系统，人工控制水温、水质，但能耗极高（水温控制系统和水质净化处理系统），是“用能源换空间和环境”的典型。' },
  ship: { title: '深远海工船养殖系统', dots: 5, image: 'image/offshoreFarmShipSystem.png', body: '既拥有封闭式养殖舱、可精准控制溶氧（液氧+制氧机双系统），实现水体循环；又像传统养殖一样，直接、免费地利用天然低温海水作为基础水源和温度调节器，极大降低了能源成本；且可有效躲避台风，并始终追寻温度适宜的优质水域。' },
};

const auditData = {
  sea: {
    name: '海水网箱',
    disease: ['★', '过度依赖抗生素等药物、物理处理，与野生鱼类接触，海虱病、寄生虫问题突出。'],
    water: ['★', '开放式排放，残饵粪便直接进入周边水域。'],
    space: ['★★', '依赖特定海域，空间竞争激烈。'],
    escape: ['★★', '风暴、船撞导致逃逸事件频发，养殖鱼与野生鱼杂交，污染基因库。'],
  },
  fresh: {
    name: '淡水网箱',
    disease: ['★★', '过度依赖抗生素等药物，与野生鱼类接触，存在与本地物种交叉感染风险。'],
    water: ['★', '开放式排放，残饵粪便直接进入周边水域。'],
    space: ['★★', '利用内陆湖泊，但与旅游、饮水等功能可能存在冲突。'],
    escape: ['★★★', '洪水、网破可能导致逃逸，影响本地土著鱼类。'],
  },
  land: {
    name: '陆基循环水系统',
    disease: ['★★★', '严格隔离防疫，但系统内一旦染病传播极快，且用药、消杀极易造成水处理系统崩溃。'],
    water: ['★★★', '隔绝污染，但集中处理废弃物，需解决陆域污染。'],
    space: ['★★★', '集约利用陆地，不占用海洋空间，依赖沿海工业用地。'],
    escape: ['★★★★', '逃逸风险极低，养殖车间相当于“生物安全堡垒”。'],
  },
  ship: {
    name: '深远海工船',
    disease: ['★★★★', '物理隔离 + 源头洁净。深海冷水病原极少，加上封闭系统，构成“双重屏障”。'],
    water: ['★★★★', '废物全收集。粪便残饵被收集、脱水，可作为优质有机肥“反哺陆地”，实现真正的陆海循环。'],
    space: ['★★★★', '不占耕地、不争淡水，利用远海资源，拓展了国家“海上粮仓”的边界。'],
    escape: ['★★★★', '封闭舱体 + 移动避灾，逃逸风险近乎为零。'],
  },
};

const auditLabels = { disease: '病害与寄生虫防控', water: '水体污染与生态影响', space: '养殖空间与土地/海岸线占用', escape: '野生种群遗传污染（逃逸风险）' };

function updateScreenScales() {
  const viewport = window.visualViewport;
  const width = viewport?.width || window.innerWidth;
  const height = viewport?.height || window.innerHeight;
  const freshnessScale = Math.min(width / freshnessDesignSize.width, height / freshnessDesignSize.height);
  const journeyScale = Math.min(width / journeyDesignSize.width, height / journeyDesignSize.height);
  app.style.setProperty('--freshness-scale', String(Math.max(freshnessScale, 0.01)));
  app.style.setProperty('--journey-scale', String(Math.max(journeyScale, 0.01)));
}

function preloadDialogImages() {
  Object.values(dialogs).forEach(({ image: source }) => {
    const image = new Image();
    image.decoding = 'async';
    image.src = source;
  });
}

function chapterFor(section) {
  if (section.startsWith('origin')) return 'origin-intro';
  if (section.startsWith('system')) return 'system-intro';
  if (section.startsWith('audit')) return 'audit-intro';
  if (['future-intro', 'freshness', 'journey', 'china'].includes(section)) return 'future-intro';
  return 'home';
}

function showSection(name) {
  const previous = state.section;
  const target = order.includes(name) ? name : 'home';
  state.section = target;
  sections.forEach((section) => {
    const active = section.dataset.screen === target;
    section.hidden = !active;
    section.classList.toggle('is-active', active);
  });
  app.dataset.currentScreen = target;
  window.dispatchEvent(new CustomEvent('lianshen:screenchange', { detail: { screen: target } }));
  navItems.forEach((item) => item.setAttribute('aria-current', String(item.dataset.navTarget === chapterFor(target))));
  if (location.hash !== `#${target}`) history.replaceState(null, '', `#${target}`);
  if (target !== previous) resetDemoStep(target);
  publishPresentationState();
}

function nextPage(direction = 1) {
  if (state.section === 'origin-map') {
    stepMap(direction);
    return;
  }
  if (state.section === 'system') {
    stepSystem(direction);
    return;
  }
  if (state.section === 'audit') {
    stepAuditTechnology(direction);
    return;
  }
  if (state.section === 'journey') {
    stepJourney(direction);
    return;
  }
  if (state.section === 'china' && direction > 0) {
    if (!state.blueprintOpen) toggleBlueprint();
    else showSection('home');
    return;
  }
  if (state.section === 'freshness' && direction > 0) {
    if (!raceScreen.classList.contains('race-active')) { restartRace(); return; }
  }
  const index = order.indexOf(state.section);
  showSection(order[Math.max(0, Math.min(order.length - 1, index + direction))]);
}

function nextSection() {
  const index = order.indexOf(state.section);
  showSection(order[Math.min(order.length - 1, index + 1)]);
}

function resetDemoStep(section) {
  if (section === 'origin-map') state.mapDialogIndex = -1;
  if (section === 'system') state.systemDialogIndex = -1;
  if (section === 'audit') {
    state.auditTechnology = 'sea';
    state.auditDimension = 'disease';
    updateAudit();
  }
  if (section === 'freshness') resetFreshness();
  if (section === 'journey') selectJourney('egg');
  if (section === 'china') resetBlueprint();
}

function openMapDialogAt(index) {
  if (index < 0 || index >= mapDialogOrder.length) return;
  state.mapDialogIndex = index;
  openDialog(mapDialogOrder[index], state.trigger);
}

function stepMap(direction) {
  const next = state.mapDialogIndex + direction;
  if (next >= 0 && next < mapDialogOrder.length) { openMapDialogAt(next); return; }
  if (dialog.open) closeDialog();
  if (direction > 0) showSection('system-intro');
  else showSection('origin-intro');
}

function openSystemDialogAt(index) {
  if (index < 0 || index >= systemDialogOrder.length) return;
  const trigger = state.trigger;
  if (dialog.open) dialog.close();
  state.systemDialogIndex = index;
  openDialog(systemDialogOrder[index], trigger);
}

function stepSystem(direction) {
  const next = state.systemDialogIndex + direction;
  if (next >= 0 && next < systemDialogOrder.length) { openSystemDialogAt(next); return; }
  if (dialog.open) closeDialog();
  if (direction > 0) showSection('audit-intro');
  else showSection('system-intro');
}

function stepAuditTechnology(direction) {
  const current = auditTechnologyOrder.indexOf(state.auditTechnology);
  const next = current + direction;
  if (next >= 0 && next < auditTechnologyOrder.length) {
    state.auditDimension = 'disease';
    selectAuditTechnology(auditTechnologyOrder[next]);
    return;
  }
  if (direction > 0) showSection('future-intro');
  else showSection('audit-intro');
}

function openDialog(key, trigger) {
  const item = dialogs[key];
  if (!item) return;
  state.dialog = key;
  const systemIndex = systemDialogOrder.indexOf(key);
  if (systemIndex >= 0) state.systemDialogIndex = systemIndex;
  const mapIndex = mapDialogOrder.indexOf(key);
  if (mapIndex >= 0) state.mapDialogIndex = mapIndex;
  state.trigger = trigger || document.activeElement;
  dialogTitle.textContent = item.title;
  dialogQuote.textContent = item.quote;
  dialogBody.textContent = item.body;
  const isSystem = key.includes('cage') || key === 'land-ras' || key === 'ship';
  dialog.classList.toggle('system-dialog', isSystem);
  dialogKicker.hidden = isSystem;
  dialogQuote.hidden = isSystem;
  dialogKicker.textContent = isSystem ? '' : '起源与环境';
  if (!isSystem) dialogQuote.textContent = item.quote;
  dialogDots.hidden = !isSystem;
  dialogDots.querySelectorAll('i').forEach((dot, index) => dot.classList.toggle('is-filled', index < (item.dots || 0)));
  dialogImage.style.backgroundImage = `url("${item.image}")`;
  if (!dialog.open) dialog.showModal();
  publishPresentationState();
}

function closeDialog() {
  if (!dialog.open) return;
  dialog.close();
  if (dialog.open) dialog.removeAttribute('open');
  state.dialog = null;
  state.trigger?.focus();
  publishPresentationState();
}

function updateAudit() {
  const technology = auditData[state.auditTechnology];
  const [stars, copy] = technology[state.auditDimension];
  document.querySelectorAll('[data-audit-technology]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.auditTechnology === state.auditTechnology)));
  document.querySelectorAll('[data-audit]').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.audit === state.auditDimension)));
  auditPanel.dataset.auditDimension = state.auditDimension;
  auditPanel.querySelector('h2').textContent = `${technology.name}—${auditLabels[state.auditDimension]}`;
  auditStars.setAttribute('aria-label', `${stars.length} 星`);
  auditStars.querySelectorAll('i').forEach((star, index) => star.classList.toggle('is-filled', index < stars.length));
  auditPanel.querySelector('[data-audit-copy]').textContent = copy;
}

function selectAuditTechnology(key) {
  if (!auditData[key]) return;
  state.auditTechnology = key;
  updateAudit();
  publishPresentationState();
}

function selectAudit(key) {
  if (!auditLabels[key]) return;
  state.auditDimension = key;
  updateAudit();
  publishPresentationState();
}

function stopRaceFlightMotions() {
  raceFlightTimers.forEach((timer) => window.clearTimeout(timer));
  raceFlightTimers = [];
  raceScreen.querySelectorAll('.route-flight-motion').forEach((motion) => {
    try {
      motion.endElement();
    } catch {
      // The motion may not have started yet.
    }
  });
}

function startRaceFlightMotions() {
  stopRaceFlightMotions();
  raceScreen.querySelectorAll('.route-flight-motion').forEach((motion) => {
    const delay = Math.max(0, Number(motion.dataset.delay) || 0);
    const timer = window.setTimeout(() => {
      if (!raceScreen.classList.contains('race-active')) return;
      motion.beginElement();
    }, delay);
    raceFlightTimers.push(timer);
  });
}

function restartRace() {
  state.freshness = {
    active: true,
    runId: state.freshness.runId + 1,
    startedAt: Date.now(),
  };
  raceScreen.classList.remove('race-active');
  void raceScreen.offsetWidth;
  raceScreen.classList.add('race-active');
  startRaceFlightMotions();
  raceButton.textContent = '再次竞速';
  publishPresentationState();
}

function resetFreshness() {
  state.freshness = { ...state.freshness, active: false, startedAt: 0 };
  stopRaceFlightMotions();
  raceScreen.classList.remove('race-active');
  raceButton.textContent = '开始竞速';
  publishPresentationState();
}

function advanceFreshness() {
  restartRace();
}

function selectJourney(key) {
  if (!journeyOrder.includes(key)) return;
  state.journey = key;
  const index = journeyOrder.indexOf(key);
  const page = Math.floor(index / 3);
  const pageIndex = index % 3;
  const stage = document.querySelector('[data-journey-viewport]');
  stage.dataset.journeyPage = String(page);
  stage.style.setProperty('--journey-progress', `${((pageIndex + 0.5) / 3) * 100}%`);
  document.querySelectorAll('[data-journey-card]').forEach((card) => {
    const cardIndex = journeyOrder.indexOf(card.dataset.journeyCard);
    card.hidden = Math.floor(cardIndex / 3) !== page;
  });
  document.querySelectorAll('[data-journey]').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.journey === key)));
  publishPresentationState();
}

function stepJourney(direction) {
  const next = journeyOrder.indexOf(state.journey) + direction;
  if (next >= 0 && next < journeyOrder.length) { selectJourney(journeyOrder[next]); return; }
  if (direction > 0) showSection('china');
  else showSection('freshness');
}

function resetBlueprint() {
  state.blueprintOpen = false;
  chinaScreen.classList.remove('is-blueprint-open');
  blueprintTrigger.setAttribute('aria-expanded', 'false');
  blueprintCards.classList.remove('is-visible');
  blueprintCards.hidden = true;
  publishPresentationState();
}

function toggleBlueprint() {
  state.blueprintOpen = !state.blueprintOpen;
  chinaScreen.classList.toggle('is-blueprint-open', state.blueprintOpen);
  blueprintTrigger.setAttribute('aria-expanded', String(state.blueprintOpen));
  if (state.blueprintOpen) {
    blueprintCards.hidden = false;
    requestAnimationFrame(() => blueprintCards.classList.add('is-visible'));
    publishPresentationState();
    return;
  }
  blueprintCards.addEventListener('transitionend', () => {
    if (!state.blueprintOpen) blueprintCards.hidden = true;
  }, { once: true });
  blueprintCards.classList.remove('is-visible');
  publishPresentationState();
}

function getPresentationState() {
  return {
    section: state.section,
    dialog: state.dialog,
    mapDialogIndex: state.mapDialogIndex,
    systemDialogIndex: state.systemDialogIndex,
    auditTechnology: state.auditTechnology,
    auditDimension: state.auditDimension,
    journey: state.journey,
    blueprintOpen: state.blueprintOpen,
    freshness: { ...state.freshness },
  };
}

function applyFreshness(next) {
  const freshness = next && typeof next === 'object' ? next : {};
  const shouldRestart = Boolean(freshness.active)
    && (!state.freshness.active || freshness.runId !== state.freshness.runId);
  state.freshness = {
    active: Boolean(freshness.active),
    runId: Number.isSafeInteger(freshness.runId) ? freshness.runId : 0,
    startedAt: Number.isFinite(freshness.startedAt) ? freshness.startedAt : 0,
  };
  if (!state.freshness.active) {
    stopRaceFlightMotions();
    raceScreen.classList.remove('race-active');
    raceButton.textContent = '开始竞速';
    return;
  }
  if (shouldRestart) {
    raceScreen.classList.remove('race-active');
    void raceScreen.offsetWidth;
    raceScreen.classList.add('race-active');
    startRaceFlightMotions();
  }
  raceButton.textContent = '再次竞速';
}

function applyPresentationState(next) {
  if (!next || typeof next !== 'object') return;
  showSection(next.section);
  state.mapDialogIndex = Number.isInteger(next.mapDialogIndex) ? next.mapDialogIndex : -1;
  state.systemDialogIndex = Number.isInteger(next.systemDialogIndex) ? next.systemDialogIndex : -1;
  state.auditTechnology = auditData[next.auditTechnology] ? next.auditTechnology : 'sea';
  state.auditDimension = auditLabels[next.auditDimension] ? next.auditDimension : 'disease';
  updateAudit();
  selectJourney(journeyOrder.includes(next.journey) ? next.journey : 'egg');
  applyFreshness(next.freshness);

  const blueprintOpen = Boolean(next.blueprintOpen);
  if (state.blueprintOpen !== blueprintOpen) toggleBlueprint();
  if (next.dialog && dialogs[next.dialog]) openDialog(next.dialog, null);
  else closeDialog();
}

document.addEventListener('click', (event) => {
  if (document.body.dataset.presentationLocked === 'true') return;
  const nav = event.target.closest('[data-nav-target]');
  if (nav) { event.preventDefault(); showSection(nav.dataset.navTarget); return; }
  const item = event.target.closest('[data-dialog]');
  if (item) { openDialog(item.dataset.dialog, item); return; }
  const technology = event.target.closest('[data-audit-technology]');
  if (technology) { selectAuditTechnology(technology.dataset.auditTechnology); return; }
  const audit = event.target.closest('[data-audit]');
  if (audit) { selectAudit(audit.dataset.audit); return; }
  const journey = event.target.closest('[data-journey]');
  if (journey) { selectJourney(journey.dataset.journey); return; }
  const action = event.target.closest('[data-action]');
  if (!action) return;
  if (action.dataset.action === 'next') {
    if (state.section === 'journey') stepJourney(1);
    else nextSection();
  }
  if (action.dataset.action === 'close-dialog') closeDialog();
  if (action.dataset.action === 'freshness') advanceFreshness();
  if (action.dataset.action === 'blueprint') toggleBlueprint();
  if (action.dataset.action === 'return-home') showSection('home');
});

dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });
dialog.addEventListener('close', () => {
  state.dialog = null;
  publishPresentationState();
});
document.addEventListener('keydown', (event) => {
  if (document.body.dataset.presentationLocked === 'true') return;
  const shortcuts = { '1': 'origin-intro', '2': 'system-intro', '3': 'audit-intro', '4': 'future-intro' };
  if (event.key === '1' || event.key === '2' || event.key === '3' || event.key === '4') {
    event.preventDefault();
    if (dialog.open) closeDialog();
    showSection(shortcuts[event.key]);
    return;
  }
  if (event.key === '0' || event.key === 'Home') {
    event.preventDefault();
    if (dialog.open) closeDialog();
    showSection('home');
    return;
  }
  const isTvBack = ['Backspace', 'BrowserBack', 'GoBack', 'XF86Back'].includes(event.key)
    || event.keyCode === 10009
    || event.keyCode === 461;
  if (isTvBack) {
    event.preventDefault();
    if (dialog.open) closeDialog();
    else nextPage(-1);
    return;
  }
  if (dialog.open) {
    if (event.key === 'Escape') closeDialog();
    if (event.key === 'ArrowRight') { event.preventDefault(); nextPage(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); nextPage(-1); }
    return;
  }
  if (event.key === 'Enter' && event.target === document.body) {
    event.preventDefault();
    nextPage();
    return;
  }
  if (event.key === 'ArrowRight') { event.preventDefault(); nextPage(); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); nextPage(-1); }
});
window.addEventListener('hashchange', () => showSection(location.hash.slice(1) || 'home'));
window.addEventListener('resize', updateScreenScales, { passive: true });
window.visualViewport?.addEventListener('resize', updateScreenScales, { passive: true });
updateScreenScales();
showSection(location.hash.slice(1) || 'home');
updateAudit();
selectJourney('egg');
if ('requestIdleCallback' in window) {
  window.requestIdleCallback(preloadDialogImages, { timeout: 1200 });
} else {
  window.setTimeout(preloadDialogImages, 400);
}

initializePresentationSync({
  applyState: applyPresentationState,
  getState: getPresentationState,
});
