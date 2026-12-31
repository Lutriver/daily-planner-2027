(() => {
  'use strict';

  const {
    YEAR, THEME_PRESETS, NAV_GROUPS,
    createInitialState, loadState, saveState, formatINR
  } = window.PlannerData;

  const {
    renderGoalCircleSvg, renderWeightChartSvg,
    renderIncomeExpenseChartSvg, renderNetSavingsChartSvg
  } = window.PlannerCharts;

  let state = loadState();
  let activeView = 'overview';
  let selectedKey = getDefault2027Key();
  let calendarMonth = parseKey(selectedKey).getMonth();
  let pixelLens = 'habits'; // mood | habits | fitness | learning | spending
  let selectedWeightIdx = -1;
  let showWeightHistory = false;
  let photoCompareMode = false;
  let photoCompareIds = [];
  let financeMonth = '2027-06';
  let financeChartRange = 'monthly';
  let financeIeIdx = -1;
  let financeSavIdx = -1;
  let financeTxFilter = 'all';
  let financeTxShowAll = false;
  let studyTimerStart = null;
  let studyTimerInterval = null;
  let journalSearch = '';
  let journalComposerOpen = false;
  let editMode = false;
  let suppressNextClick = false;
  let activeDrag = null;
  let pond = null;

  const el = {
    sidebar: document.getElementById('left-sidebar'),
    backdrop: document.getElementById('drawer-backdrop'),
    leftNav: document.getElementById('left-nav'),
    btnOpenDrawer: document.getElementById('btn-open-drawer'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    headerEyebrow: document.getElementById('header-eyebrow'),
    headerTitle: document.getElementById('header-title'),
    btnJumpToday: document.getElementById('btn-jump-today'),
    weekStripWrap: document.getElementById('week-strip-wrap'),
    weekStrip: document.getElementById('week-strip'),
    btnPrevWeek: document.getElementById('btn-prev-week'),
    btnNextWeek: document.getElementById('btn-next-week'),
    pondBanner: document.getElementById('pond-banner'),
    pondCanvas: document.getElementById('koi-pond-canvas'),
    pondCaption: document.getElementById('pond-caption'),
    btnPondTheme: document.getElementById('btn-pond-theme'),
    btnPondExpand: document.getElementById('btn-pond-expand'),
    btnPondMinimize: document.getElementById('btn-pond-minimize'),
    viewRoot: document.getElementById('view-root'),
    bottomBtns: Array.from(document.querySelectorAll('.bottom-nav .nav-btn')),
    modal: document.getElementById('app-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    toast: document.getElementById('toast')
  };

  // --- Helpers ---
  function pad2(n) { return String(n).padStart(2, '0'); }
  function toKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function clamp2027(d) {
    const s = new Date(YEAR, 0, 1), e = new Date(YEAR, 11, 31);
    return d < s ? s : d > e ? e : d;
  }
  function getDefault2027Key() {
    const now = new Date();
    return now.getFullYear() === YEAR ? toKey(now) : `${YEAR}-01-01`;
  }
  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function showToast(msg, undoFn = null) {
    el.toast.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = msg;
    el.toast.appendChild(span);

    if (typeof undoFn === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo-btn';
      btn.textContent = 'Undo';
      btn.addEventListener('click', () => {
        undoFn();
        el.toast.classList.add('hidden');
      });
      el.toast.appendChild(btn);
    }

    el.toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.toast.classList.add('hidden'), undoFn ? 5000 : 2300);
  }

  function getCollectionArray(col) {
    if (col === 'transactions') return state.finance.transactions;
    return state[col];
  }

  function deleteItemWithUndo(col, itemId) {
    const arr = getCollectionArray(col);
    if (!Array.isArray(arr)) return;
    const idx = arr.findIndex((x) => x.id === itemId);
    if (idx === -1) return;
    const [removed] = arr.splice(idx, 1);
    persist();
    render();
    const label = removed.name || removed.title || removed.text || removed.week || 'item';
    showToast(`Deleted "${label}"`, () => {
      const target = getCollectionArray(col);
      target.splice(Math.min(idx, target.length), 0, removed);
      persist();
      render();
      showToast(`Restored "${label}"`);
    });
  }
  const SYNC_CFG_KEY = 'daily_planner_2027_sync_cfg';
  let autoSyncTimer = null;

  function loadSyncCfg() {
    try {
      const raw = localStorage.getItem(SYNC_CFG_KEY);
      if (!raw) return { url: '', profile: 'planner_data', token: '', autoSync: false, lastSync: '' };
      const parsed = JSON.parse(raw);
      return {
        url: String(parsed.url || '').trim(),
        profile: String(parsed.profile || 'planner_data').trim() || 'planner_data',
        token: String(parsed.token || ''),
        autoSync: Boolean(parsed.autoSync),
        lastSync: String(parsed.lastSync || '')
      };
    } catch {
      return { url: '', profile: 'planner_data', token: '', autoSync: false, lastSync: '' };
    }
  }

  function saveSyncCfg(cfg) {
    localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  }

  function stripPhotosForSync(data) {
    const copy = JSON.parse(JSON.stringify(data));
    if (copy.fitness && Array.isArray(copy.fitness.photos)) {
      copy.fitness.photos = copy.fitness.photos.map((p) => ({
        id: p.id, date: p.date, label: p.label, dataUrl: ''
      }));
    }
    if (Array.isArray(copy.memories)) {
      copy.memories = copy.memories.map((m) => ({
        ...m, photoDataUrl: ''
      }));
    }
    return copy;
  }

  function mergeLocalPhotos(remoteData) {
    const localFitnessPhotos = {};
    if (state.fitness && Array.isArray(state.fitness.photos)) {
      state.fitness.photos.forEach((p) => { if (p.id && p.dataUrl) localFitnessPhotos[p.id] = p.dataUrl; });
    }
    if (remoteData.fitness && Array.isArray(remoteData.fitness.photos)) {
      remoteData.fitness.photos = remoteData.fitness.photos
        .map((p) => ({ ...p, dataUrl: p.dataUrl || localFitnessPhotos[p.id] || '' }))
        .filter((p) => Boolean(p.dataUrl));
    }
    const localMemPhotos = {};
    if (Array.isArray(state.memories)) {
      state.memories.forEach((m) => { if (m.id && m.photoDataUrl) localMemPhotos[m.id] = m.photoDataUrl; });
    }
    if (Array.isArray(remoteData.memories)) {
      remoteData.memories = remoteData.memories.map((m) => ({
        ...m, photoDataUrl: m.photoDataUrl || localMemPhotos[m.id] || ''
      }));
    }
    return remoteData;
  }

  async function pushToGoogleSheets(silent = false) {
    const cfg = loadSyncCfg();
    if (!cfg.url) {
      if (!silent) showToast('Add your Google Sheets Web App URL first');
      return false;
    }
    try {
      const updatedAt = new Date().toISOString();
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          profile: cfg.profile || 'planner_data',
          token: cfg.token || '',
          updatedAt,
          data: stripPhotosForSync(state)
        })
      });
      const json = await res.json();
      if (!json || !json.ok) {
        if (!silent) showToast(`Sync failed: ${(json && json.error) || 'Check URL/passphrase'}`);
        return false;
      }
      cfg.lastSync = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      saveSyncCfg(cfg);
      if (!silent) {
        showToast('Synced to Google Sheets');
        if (activeView === 'settings') render();
      }
      return true;
    } catch {
      if (!silent) showToast('Could not reach Google Sheets URL');
      return false;
    }
  }

  async function pullFromGoogleSheets() {
    const cfg = loadSyncCfg();
    if (!cfg.url) {
      showToast('Add your Google Sheets Web App URL first');
      return false;
    }
    try {
      const qs = new URLSearchParams({
        action: 'pull',
        profile: cfg.profile || 'planner_data',
        token: cfg.token || ''
      });
      const sep = cfg.url.includes('?') ? '&' : '?';
      const res = await fetch(`${cfg.url}${sep}${qs.toString()}`);
      const json = await res.json();
      if (!json || !json.ok) {
        showToast(`Pull failed: ${(json && json.error) || 'Check URL/passphrase'}`);
        return false;
      }
      if (json.empty || !json.data) {
        showToast('No data found in this Sheet tab yet');
        return false;
      }
      state = mergeLocalPhotos(json.data);
      saveState(state);
      cfg.lastSync = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      saveSyncCfg(cfg);
      applyTheme();
      render();
      showToast('Pulled latest data from Google Sheets');
      return true;
    } catch {
      showToast('Could not pull from Google Sheets URL');
      return false;
    }
  }

  function scheduleAutoSync() {
    const cfg = loadSyncCfg();
    if (!cfg.autoSync || !cfg.url) return;
    clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => { pushToGoogleSheets(true); }, 2500);
  }

  function persist() {
    saveState(state);
    scheduleAutoSync();
  }

  function getDay(key) {
    return state.days[key] || { completed: [], mood: '', energy: 3, oneLine: '', notes: '' };
  }
  function ensureDay(key) {
    if (!state.days[key]) state.days[key] = { completed: [], mood: '', energy: 3, oneLine: '', notes: '' };
    return state.days[key];
  }

  // --- Theme Studio & Pond ---
  function applyTheme() {
    const preset = THEME_PRESETS[state.theme.preset] || THEME_PRESETS.washi;
    const dark = state.theme.darkMode || preset.isDark;
    const root = document.documentElement.style;

    root.setProperty('--bg', dark && !preset.isDark ? '#121518' : preset.bg);
    root.setProperty('--surface', dark && !preset.isDark ? '#1C2126' : preset.surface);
    root.setProperty('--card', dark && !preset.isDark ? '#232930' : preset.card);
    root.setProperty('--ink', dark && !preset.isDark ? '#F2F4F7' : preset.ink);
    root.setProperty('--muted', dark && !preset.isDark ? '#9BA3AE' : preset.muted);
    root.setProperty('--border', dark && !preset.isDark ? '#323A44' : preset.border);
    root.setProperty('--primary', preset.primary);
    root.setProperty('--primary-soft', dark && !preset.isDark ? '#1E3329' : preset.primarySoft);
    root.setProperty('--accent', preset.accent);
    root.setProperty('--accent-soft', dark && !preset.isDark ? '#3A2620' : preset.accentSoft);

    if (pond) {
      pond.setConfig({
        scene: state.theme.scene || 'koi',
        waterColor: state.theme.pondWater || preset.pondWater,
        koiColor: state.theme.koiColor || preset.koiColor,
        moonSky: state.theme.moonSky || '#0B1636',
        moonColor: state.theme.moonColor || '#F4F6FC',
        forestBg: state.theme.forestBg || '#092216',
        fireflyColor: state.theme.fireflyColor || '#FFE46E',
        balloonSky: state.theme.balloonSky || '#4FA9DC',
        balloonTint: state.theme.balloonTint || preset.accent,
        rain: Boolean(state.theme.rain),
        dayNight: state.theme.dayNight || 'day'
      });
    }
    const sceneNames = { koi: 'Pond', moon: 'Moon Garden', firefly: 'Firefly Forest', balloon: 'Balloon Sky' };
    const scene = state.theme.scene || 'koi';
    const sceneLabel = sceneNames[scene] || 'Pond';
    const modeLabel = state.theme.dayNight === 'night' ? 'Night' : state.theme.dayNight === 'auto' ? 'Auto' : 'Day';
    el.pondCaption.textContent = scene === 'koi'
      ? `${preset.name} ${sceneLabel} · ${modeLabel}${state.theme.rain ? ' · Rain' : ''}`
      : `${preset.name} · ${sceneLabel}`;
  }

  // --- Navigation ---
  function buildLeftNav() {
    el.leftNav.innerHTML = '';
    NAV_GROUPS.forEach((grp) => {
      const lbl = document.createElement('div');
      lbl.className = 'nav-group-label';
      lbl.textContent = grp.label;
      el.leftNav.appendChild(lbl);

      grp.items.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `left-nav-btn${item.id === activeView ? ' active' : ''}`;
        btn.innerHTML = `<span>${item.icon}</span><span>${esc(item.label)}</span>`;
        btn.addEventListener('click', () => {
          navigate(item.id);
          closeDrawer();
        });
        el.leftNav.appendChild(btn);
      });
    });
  }

  function openDrawer() {
    el.sidebar.classList.add('open');
    el.backdrop.classList.remove('hidden');
  }
  function closeDrawer() {
    el.sidebar.classList.remove('open');
    el.backdrop.classList.add('hidden');
  }

  function navigate(viewId) {
    activeView = viewId;
    buildLeftNav();
    el.bottomBtns.forEach((b) => b.classList.toggle('active', b.dataset.nav === viewId));
    render();
  }

  function renderHeader() {
    const allItems = NAV_GROUPS.flatMap((g) => g.items);
    const meta = allItems.find((i) => i.id === activeView) || { label: 'Overview', icon: '🏡' };
    const date = parseKey(selectedKey);

    if (activeView === 'planner') {
      el.headerEyebrow.textContent = '2027 PLANNER';
      el.headerTitle.textContent = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      el.weekStripWrap.classList.remove('hidden');
      renderWeekStrip(date);
    } else {
      el.headerEyebrow.textContent = '2027 LIFE OS';
      el.headerTitle.textContent = `${meta.icon} ${meta.label}`;
      el.weekStripWrap.classList.add('hidden');
    }

    const showPond = activeView === 'overview' || activeView === 'settings';
    el.pondBanner.classList.toggle('hidden', !showPond);
    if (showPond && pond) setTimeout(() => pond.resize(), 20);
  }

  function renderWeekStrip(selectedDate) {
    const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    el.weekStrip.innerHTML = '';
    const start = addDays(selectedDate, -selectedDate.getDay());
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const in2027 = d.getFullYear() === YEAR;
      const key = toKey(d);
      const rec = in2027 ? getDay(key) : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `week-day-btn${!in2027 ? ' out-of-year' : ''}${key === selectedKey ? ' active' : ''}${rec && rec.completed.length ? ' has-data' : ''}`;
      btn.innerHTML = `<span class="wd-name">${SHORT[d.getDay()]}</span><span class="wd-num">${d.getDate()}</span><span class="wd-dot"></span>`;
      if (in2027) {
        btn.addEventListener('click', () => { selectedKey = key; render(); });
      } else {
        btn.disabled = true;
      }
      el.weekStrip.appendChild(btn);
    }
  }

  // --- Modal Helper ---
  function openModal(title, html, onMount) {
    el.modalTitle.textContent = title;
    el.modalBody.innerHTML = html;
    el.modal.classList.remove('hidden');
    if (onMount) onMount(el.modalBody);
  }
  function closeModal() { el.modal.classList.add('hidden'); }

  const GOAL_CATEGORIES = ['Personal', 'Fitness', 'Finance', 'Reading', 'Career', 'Health', 'Creative', 'Travel'];
  const GOAL_UNITS = ['days', 'km', '₹', 'books', 'pages', 'kg', 'hours', 'sessions', 'count', 'number', 'milestone'];

  function parseNumeric(str) {
    const cleaned = String(str || '').replace(/[,₹\s]/g, '');
    const m = cleaned.match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  }

  function parseGoalTarget(goal) {
    const raw = String((goal && goal.targetLabel) || '').trim();
    let unit = 'milestone';
    let targetStr = raw;
    let achievedFromLabel = NaN;

    if (raw.includes('/')) {
      const parts = raw.split('/');
      achievedFromLabel = parseNumeric(parts[0]);
      targetStr = parts[1].trim();
    }

    if (targetStr.startsWith('₹')) {
      unit = '₹';
      targetStr = targetStr.slice(1).trim();
    } else {
      for (const u of GOAL_UNITS) {
        if (u === '₹' || u === 'milestone') continue;
        if (targetStr.toLowerCase().endsWith(` ${u}`)) {
          unit = u;
          targetStr = targetStr.slice(0, -(u.length + 1)).trim();
          break;
        }
      }
    }

    const targetNum = parseNumeric(targetStr);
    let achieved = goal && goal.achieved !== undefined && goal.achieved !== '' ? Number(goal.achieved) : achievedFromLabel;
    if (isNaN(achieved) && !isNaN(targetNum) && targetNum > 0) {
      achieved = Math.round(((Number(goal.progress) || 0) / 100) * targetNum * 10) / 10;
    }
    return { val: targetStr, unit, targetNum, achieved: isNaN(achieved) ? '' : achieved };
  }

  function formatGoalTarget(val, unit, achieved) {
    const v = String(val || '').trim();
    if (!v) return unit === 'milestone' ? '2027 Target' : `0 ${unit}`;
    const hasAch = achieved !== '' && achieved !== undefined && !isNaN(Number(achieved));
    if (unit === '₹') return hasAch ? `₹${Number(achieved).toLocaleString('en-IN')} / ₹${v}` : `₹${v}`;
    if (unit === 'milestone') return v;
    return hasAch ? `${achieved} / ${v} ${unit}` : `${v} ${unit}`;
  }

  function renderGoalFormFields(goal) {
    const parsed = parseGoalTarget(goal);
    return `
      <label class="field-label" for="g-title">Goal title</label>
      <input type="text" class="text-input" value="${esc(goal.title)}" id="g-title" placeholder="e.g., Run a half marathon" required>
      <label class="field-label" for="g-cat">Category</label>
      <select class="text-input" id="g-cat">
        ${GOAL_CATEGORIES.map((c) => `<option value="${c}"${goal.category === c ? ' selected' : ''}>${c}</option>`).join('')}
      </select>
      <div class="grid-2" style="grid-template-columns:1fr 1fr 1fr">
        <div>
          <label class="field-label" for="g-achieved">Achieved</label>
          <input type="number" step="any" min="0" class="text-input" value="${esc(parsed.achieved)}" id="g-achieved" placeholder="0">
        </div>
        <div>
          <label class="field-label" for="g-target-val">Target</label>
          <input type="text" class="text-input" value="${esc(parsed.val)}" id="g-target-val" placeholder="100">
        </div>
        <div>
          <label class="field-label" for="g-target-unit">Unit</label>
          <select class="text-input" id="g-target-unit">
            ${GOAL_UNITS.map((u) => `<option value="${u}"${parsed.unit === u ? ' selected' : ''}>${u}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
  }

  function mountGoalDial(box, initialPct, onSubmit) {
    let currentPct = Math.max(0, Math.min(100, Number(initialPct) || 0));
    const R = 60;
    const CIRC = 2 * Math.PI * R;
    const svg = box.querySelector('#goal-dial-svg');
    const arc = box.querySelector('#dial-arc');
    const knob = box.querySelector('#dial-knob');
    const pctText = box.querySelector('#dial-pct-text');
    const achievedInput = box.querySelector('#g-achieved');
    const targetInput = box.querySelector('#g-target-val');

    function setDial(pct, syncAchieved = true) {
      currentPct = Math.max(0, Math.min(100, Math.round(pct)));
      arc.style.strokeDashoffset = (CIRC * (1 - currentPct / 100)).toFixed(2);
      const ang = (currentPct / 100) * Math.PI * 2 - Math.PI / 2;
      knob.setAttribute('cx', (80 + Math.cos(ang) * R).toFixed(1));
      knob.setAttribute('cy', (80 + Math.sin(ang) * R).toFixed(1));
      pctText.textContent = `${currentPct}%`;

      if (syncAchieved && achievedInput) {
        const tNum = parseNumeric(targetInput.value);
        if (!isNaN(tNum) && tNum > 0) {
          const rawAch = (currentPct / 100) * tNum;
          achievedInput.value = Number.isInteger(tNum) && tNum >= 10
            ? String(Math.round(rawAch))
            : String(Math.round(rawAch * 10) / 10);
        }
      }
    }

    function syncDialFromAchieved() {
      const aNum = parseNumeric(achievedInput.value);
      const tNum = parseNumeric(targetInput.value);
      if (!isNaN(aNum) && !isNaN(tNum) && tNum > 0) {
        setDial((aNum / tNum) * 100, false);
      }
    }

    function updateFromPointer(e) {
      const rect = svg.getBoundingClientRect();
      let ang = Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2)) + Math.PI / 2;
      if (ang < 0) ang += Math.PI * 2;
      setDial((ang / (Math.PI * 2)) * 100, true);
    }

    setDial(currentPct, false);
    if (achievedInput) achievedInput.addEventListener('input', syncDialFromAchieved);
    if (targetInput) targetInput.addEventListener('input', syncDialFromAchieved);

    let dialing = false;
    svg.addEventListener('pointerdown', (e) => {
      dialing = true;
      try { svg.setPointerCapture(e.pointerId); } catch {}
      updateFromPointer(e);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!dialing) return;
      e.preventDefault();
      updateFromPointer(e);
    });
    const endDial = (e) => {
      if (!dialing) return;
      dialing = false;
      try { svg.releasePointerCapture(e.pointerId); } catch {}
    };
    svg.addEventListener('pointerup', endDial);
    svg.addEventListener('pointercancel', endDial);

    box.querySelectorAll('[data-dial-step]').forEach((btn) => {
      btn.addEventListener('click', () => setDial(currentPct + Number(btn.dataset.dialStep), true));
    });

    box.querySelector('#f-goal-modal').addEventListener('submit', (e) => {
      e.preventDefault();
      const achVal = achievedInput ? achievedInput.value.trim() : '';
      onSubmit({
        progress: currentPct,
        achieved: achVal === '' ? undefined : Number(achVal),
        title: box.querySelector('#g-title').value.trim(),
        category: box.querySelector('#g-cat').value,
        targetLabel: formatGoalTarget(targetInput.value, box.querySelector('#g-target-unit').value, achVal)
      });
    });
  }

  function renderGoalModalBody(goal) {
    const R = 60;
    const CIRC = 2 * Math.PI * R;
    const pct = Math.max(0, Math.min(100, Number(goal.progress) || 0));
    return `
      <form class="form-stack" id="f-goal-modal">
        <div class="dial-wrap">
          <svg viewBox="0 0 160 160" class="goal-dial-svg" id="goal-dial-svg">
            <circle class="dial-track" cx="80" cy="80" r="${R}"></circle>
            <circle class="dial-arc" id="dial-arc" cx="80" cy="80" r="${R}"
              transform="rotate(-90 80 80)"
              stroke-dasharray="${CIRC.toFixed(2)}"></circle>
            <circle class="dial-knob" id="dial-knob" cx="80" cy="20" r="10"></circle>
            <text class="dial-pct-text" id="dial-pct-text" x="80" y="78" text-anchor="middle" dominant-baseline="central">${pct}%</text>
            <text class="dial-sub-text" x="80" y="102" text-anchor="middle">Drag dial</text>
          </svg>
          <div class="dial-steppers">
            <button type="button" class="secondary-btn small" data-dial-step="-10">-10%</button>
            <button type="button" class="secondary-btn small" data-dial-step="-5">-5%</button>
            <button type="button" class="secondary-btn small" data-dial-step="5">+5%</button>
            <button type="button" class="secondary-btn small" data-dial-step="10">+10%</button>
          </div>
        </div>
        ${renderGoalFormFields(goal)}
        <button class="primary-btn" type="submit">Save Goal</button>
      </form>
    `;
  }

  // --- Views ---
  function renderOverview() {
    const rec = getDay(selectedKey);
    const doneCount = rec.completed.length;
    const totalHabits = state.habits.length;
    const latestWeight = state.fitness.weights.length ? state.fitness.weights[state.fitness.weights.length - 1].kg : 65.2;

    return `
      <div class="card streak-banner">
        <div>
          <div class="muted-text">Current Streak</div>
          <div class="streak-num">🔥 ${state.streak.current} days</div>
          <div class="muted-text">🛡️ ${state.streak.restPasses} rest passes available</div>
        </div>
        <button class="secondary-btn small" id="ov-use-rest">Use Rest Pass</button>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>2027 Goals</h2><p class="muted-text">Tap to update progress</p></div>
          <button class="secondary-btn small" data-go="goals">All Goals</button>
        </div>
        <div class="grid-2 responsive-1">
          ${state.goals.map((g) => `
            <div class="goal-card interactive-tile" data-collection="goals" data-item-id="${g.id}" data-goal-id="${g.id}" style="cursor:pointer">
              <button class="tile-delete-x" type="button" aria-label="Delete ${esc(g.title)}">✕</button>
              ${renderGoalCircleSvg(g.progress)}
              <div class="goal-info">
                <div class="goal-title">${esc(g.title)}</div>
                <div class="goal-sub">${esc(g.targetLabel)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Today's Rituals</h2><p class="muted-text">${doneCount} of ${totalHabits} complete</p></div>
          <button class="secondary-btn small" data-go="planner">Open Planner</button>
        </div>
        ${state.habits.slice(0, 5).map((h) => renderHabitRow(h, rec.completed.includes(h.id))).join('')}
      </div>

      <div class="grid-2 responsive-1">
        <div class="card">
          <div class="card-head"><h3>💰 Finance</h3><button class="secondary-btn small" data-go="finance">Charts</button></div>
          <div style="font-size:20px;font-weight:800;color:var(--primary)">${formatINR(state.finance.spentThisMonth)}</div>
          <div class="muted-text">Spent this month</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>🏋️ Fitness</h3><button class="secondary-btn small" data-go="fitness">Log</button></div>
          <div style="font-size:14px;font-weight:700">Bench ${state.fitness.prs.bench}kg · Squat ${state.fitness.prs.squat}kg · DL ${state.fitness.prs.deadlift}kg</div>
          <div class="muted-text">Weight: ${latestWeight}kg → Goal ${state.fitness.targetWeight}kg</div>
        </div>
      </div>
    `;
  }

  function renderHabitRow(h, isDone) {
    return `
      <button type="button" class="habit-item interactive-tile${isDone ? ' done' : ''}" data-collection="habits" data-item-id="${h.id}" data-toggle-habit="${h.id}">
        <span class="tile-delete-x" role="button" tabindex="0" aria-label="Delete ${esc(h.name)}">✕</span>
        <span class="habit-check">${isDone ? '✓' : ''}</span>
        <span style="font-size:18px">${h.emoji || '🌿'}</span>
        <span class="habit-text">
          <span class="habit-title">${esc(h.name)}</span>
          ${h.cue ? `<span class="habit-cue">${esc(h.cue)}</span>` : ''}
        </span>
        ${h.weeklyTarget ? `<span class="habit-badge">${h.weeklyDone || 0}/${h.weeklyTarget}</span>` : ''}
      </button>
    `;
  }

  function renderPlanner() {
    const rec = getDay(selectedKey);
    const groups = [
      { key: 'morning', label: 'Morning' },
      { key: 'anytime', label: 'Anytime' },
      { key: 'evening', label: 'Evening' }
    ];
    return `
      <div class="card">
        <div class="card-head">
          <div><h2>Daily Rituals</h2><p class="muted-text">${rec.completed.length} of ${state.habits.length} done</p></div>
          <button class="primary-btn small" id="btn-add-habit">+ Add Habit</button>
        </div>
        ${groups.map((g) => {
          const list = state.habits.filter((h) => h.group === g.key);
          if (!list.length) return '';
          return `<div class="nav-group-label" style="padding-left:2px">${g.label}</div>` +
            list.map((h) => renderHabitRow(h, rec.completed.includes(h.id))).join('');
        }).join('')}
      </div>

      <div class="card">
        <h2>Write One Line &amp; Mood</h2>
        <p class="muted-text" style="margin-bottom:10px">Capture today in a single honest sentence.</p>
        <div class="mood-row">
          ${[
            ['peaceful', '🌿 Peaceful'], ['energized', '☀️ Energized'],
            ['steady', '🪨 Steady'], ['tired', '🌙 Tired'], ['overwhelmed', '🌧️ Heavy']
          ].map(([m, lbl]) => `
            <button type="button" class="mood-chip${rec.mood === m ? ' active' : ''}" data-set-mood="${m}">${lbl}</button>
          `).join('')}
        </div>
        <input id="inp-one-line" class="text-input" type="text" maxlength="180" value="${esc(rec.oneLine)}" placeholder="One sentence about today...">
        <textarea id="inp-day-notes" class="textarea-input" rows="3" style="margin-top:8px" placeholder="Gratitude & extra notes...">${esc(rec.notes)}</textarea>
      </div>
    `;
  }

  function renderHabits() {
    const rec = getDay(selectedKey);
    return `
      <div class="card streak-banner">
        <div>
          <div class="muted-text">Active Streak</div>
          <div class="streak-num">🔥 ${state.streak.current} days</div>
          <div class="muted-text">Best: ${state.streak.best} days · 🛡️ ${state.streak.restPasses} rest passes</div>
        </div>
        <button class="secondary-btn small" id="ov-use-rest">Use Rest Pass</button>
      </div>
      <div class="card">
        <div class="card-head">
          <div><h2>Habits Grid</h2><p class="muted-text">Weekly consistency &amp; daily check-in</p></div>
          <button class="primary-btn small" id="btn-add-habit">+ New Habit</button>
        </div>
        ${state.habits.map((h) => renderHabitRow(h, rec.completed.includes(h.id))).join('')}
      </div>
    `;
  }

  function renderGoals() {
    return `
      <div class="card">
        <div class="card-head">
          <div><h2>2027 Goals</h2><p class="muted-text">Track milestones with % circles</p></div>
          <button class="primary-btn small" id="btn-add-goal">+ New Goal</button>
        </div>
        <div class="grid-2 responsive-1">
          ${state.goals.map((g) => `
            <div class="goal-card interactive-tile" data-collection="goals" data-item-id="${g.id}" data-goal-id="${g.id}" style="cursor:pointer">
              <button class="tile-delete-x" type="button" aria-label="Delete ${esc(g.title)}">✕</button>
              ${renderGoalCircleSvg(g.progress)}
              <div class="goal-info">
                <div class="goal-title">${esc(g.title)}</div>
                <div class="goal-sub">${esc(g.category)} · ${esc(g.targetLabel)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function formatFitnessDate(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const d = parseKey(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatDuration(totalSec) {
    const sec = Math.max(0, Math.round(Number(totalSec) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }

  function ensureFitnessData() {
    if (!state.fitness) {
      state.fitness = {
        prs: { bench: 0, squat: 0, deadlift: 0 },
        prevPrs: {},
        prNew: {},
        bodyweight: { pushups: 0, pullups: 0, plankSec: 0, prev: {}, prNew: {} },
        targetWeight: 64,
        weights: [],
        workoutsCount: 0,
        photos: []
      };
    }
    const f = state.fitness;
    if (!f.prs) f.prs = { bench: 0, squat: 0, deadlift: 0 };
    if (!f.prevPrs) f.prevPrs = {};
    if (!f.prNew) f.prNew = {};
    if (!f.bodyweight) f.bodyweight = { pushups: 0, pullups: 0, plankSec: 0, prev: {}, prNew: {} };
    if (!f.bodyweight.prev) f.bodyweight.prev = {};
    if (!f.bodyweight.prNew) f.bodyweight.prNew = {};
    if (!Array.isArray(f.weights)) f.weights = [];
    if (!Array.isArray(f.photos)) f.photos = [];
    return f;
  }

  function renderFitness() {
    const f = ensureFitnessData();
    const bw = f.bodyweight;
    const sortedWeights = [...f.weights].sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const renderStrengthCard = (key, label) => {
      const val = Number(f.prs[key]) || 0;
      const prev = f.prevPrs[key];
      const isNew = Boolean(f.prNew[key]);
      const diff = prev != null && val > prev ? +(val - prev).toFixed(1) : 0;
      return `
        <div class="pr-card">
          <div class="pr-card-top">
            <span class="muted-text">${label}</span>
            ${isNew ? '<span class="pr-badge">New PR</span>' : ''}
          </div>
          <strong>${val > 0 ? `${val} kg` : 'Not set'}</strong>
          ${diff > 0 ? `<span class="pr-prev">Prev ${prev} kg (+${diff} kg)</span>` : ''}
        </div>
      `;
    };

    const renderBodyweightCard = (key, label, isDuration = false) => {
      const val = Number(bw[key]) || 0;
      const prev = bw.prev ? bw.prev[key] : undefined;
      const isNew = Boolean(bw.prNew && bw.prNew[key]);
      const diff = prev != null && val > prev ? val - prev : 0;
      const formatted = val > 0 ? (isDuration ? formatDuration(val) : `${val} reps`) : 'Not set';
      const prevFormatted = prev != null ? (isDuration ? formatDuration(prev) : `${prev} reps`) : '';
      const diffFormatted = diff > 0 ? (isDuration ? `+${formatDuration(diff)}` : `+${diff}`) : '';
      return `
        <div class="pr-card">
          <div class="pr-card-top">
            <span class="muted-text">${label}</span>
            ${isNew ? '<span class="pr-badge">New PR</span>' : ''}
          </div>
          <strong>${formatted}</strong>
          ${diff > 0 ? `<span class="pr-prev">Prev ${prevFormatted} (${diffFormatted})</span>` : ''}
        </div>
      `;
    };

    // Body weight stats
    let weightSummaryHtml = '';
    if (sortedWeights.length > 0) {
      const first = sortedWeights[0];
      const latest = sortedWeights[sortedWeights.length - 1];
      const target = Number(f.targetWeight) || latest.kg;
      const totalChange = +(latest.kg - first.kg).toFixed(1);
      const changeText = sortedWeights.length < 2
        ? '—'
        : `${totalChange > 0 ? '+' : ''}${totalChange} kg`;

      const losingTowardTarget = first.kg >= target;
      const remaining = losingTowardTarget
        ? +(latest.kg - target).toFixed(1)
        : +(target - latest.kg).toFixed(1);
      const remainingText = remaining <= 0 ? 'Goal reached' : `${remaining} kg to go`;

      const totalSpan = Math.abs(first.kg - target);
      const covered = losingTowardTarget ? (first.kg - latest.kg) : (latest.kg - first.kg);
      const pct = totalSpan <= 0
        ? (remaining <= 0 ? 100 : 0)
        : Math.max(0, Math.min(100, Math.round((covered / totalSpan) * 100)));

      if (selectedWeightIdx >= sortedWeights.length) selectedWeightIdx = -1;
      const selPt = selectedWeightIdx >= 0 ? sortedWeights[selectedWeightIdx] : null;

      weightSummaryHtml = `
        <div class="fitness-stats-row">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Latest</span>
            <span class="fitness-stat-val">${latest.kg} kg</span>
            <span class="fitness-stat-sub">${formatFitnessDate(latest.date)}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Total Change</span>
            <span class="fitness-stat-val">${changeText}</span>
            <span class="fitness-stat-sub">${sortedWeights.length > 1 ? `from ${first.kg} kg` : '1 entry'}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Remaining</span>
            <span class="fitness-stat-val">${remainingText}</span>
            <span class="fitness-stat-sub">Goal ${target} kg</span>
          </div>
        </div>
        <div class="fitness-progress-wrap">
          <div class="fitness-progress-head">
            <span>Goal progress</span>
            <span>${pct}%</span>
          </div>
          <div class="fitness-progress-track">
            <div class="fitness-progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
        ${renderWeightChartSvg(sortedWeights, target, selectedWeightIdx)}
        ${selPt ? `
          <div class="weight-selected-bar">
            <span><strong>${selPt.kg} kg</strong> · ${formatFitnessDate(selPt.date)}</span>
            <div style="display:flex;gap:6px">
              <button class="secondary-btn small" data-weight-edit="${selectedWeightIdx}">Edit</button>
              <button class="secondary-btn small" data-weight-del="${selectedWeightIdx}">Delete</button>
            </div>
          </div>
        ` : '<p class="muted-text" style="font-size:11px;margin-top:6px">Tap a point on the chart to inspect, edit, or delete it.</p>'}
        <div style="margin-top:8px;display:flex;justify-content:flex-end">
          <button class="secondary-btn small" id="btn-toggle-weight-list">${showWeightHistory ? 'Hide Entries' : `All Entries (${sortedWeights.length})`}</button>
        </div>
        ${showWeightHistory ? `
          <div class="weight-entries-list">
            ${[...sortedWeights].reverse().map((pt, revIdx) => {
              const idx = sortedWeights.length - 1 - revIdx;
              return `
                <div class="weight-entry-row">
                  <span><strong>${pt.kg} kg</strong> · <span class="muted-text">${formatFitnessDate(pt.date)}</span></span>
                  <div style="display:flex;gap:6px">
                    <button class="secondary-btn small" data-weight-edit="${idx}">Edit</button>
                    <button class="secondary-btn small" data-weight-del="${idx}">Delete</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      `;
    } else {
      weightSummaryHtml = `<p class="muted-text">No weight entries yet. Tap "+ Log Weight" to record your starting weight.</p>`;
    }

    const sortedPhotos = [...f.photos].sort((a, b) => String(a.date).localeCompare(String(b.date)));

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>Strength PRs</h2><p class="muted-text">${f.workoutsCount} workouts logged in 2027</p></div>
          <button class="primary-btn small" id="btn-edit-prs">Update PRs</button>
        </div>
        <div class="pr-grid">
          ${renderStrengthCard('bench', 'Bench')}
          ${renderStrengthCard('squat', 'Squat')}
          ${renderStrengthCard('deadlift', 'Deadlift')}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Bodyweight Records</h2><p class="muted-text">Personal bests & improvements</p></div>
          <button class="secondary-btn small" id="btn-edit-bw">Update</button>
        </div>
        <div class="pr-grid">
          ${renderBodyweightCard('pushups', 'Push-ups', false)}
          ${renderBodyweightCard('pullups', 'Pull-ups', false)}
          ${renderBodyweightCard('plankSec', 'Plank', true)}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Body Weight Trend</h2><p class="muted-text">Target: ${f.targetWeight} kg</p></div>
          <button class="secondary-btn small" id="btn-log-weight">+ Log Weight</button>
        </div>
        ${weightSummaryHtml}
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Transformation Photos</h2><p class="muted-text">Stored privately on this device</p></div>
          <div style="display:flex;gap:6px;align-items:center">
            ${sortedPhotos.length >= 2 ? `<button class="secondary-btn small" id="btn-toggle-photo-compare">${photoCompareMode ? 'Cancel' : 'Compare'}</button>` : ''}
            <label class="primary-btn small" style="cursor:pointer;white-space:nowrap">
              + Add Photo
              <input id="inp-fitness-photo" type="file" accept="image/*" hidden>
            </label>
          </div>
        </div>
        ${photoCompareMode ? `
          <div class="compare-banner">
            <span>Select 2 photos to compare (${photoCompareIds.length}/2)</span>
          </div>
        ` : ''}
        ${sortedPhotos.length === 0
          ? '<p class="muted-text">No transformation photos yet. Add your first progress photo to start your timeline.</p>'
          : `<div class="photo-grid">${sortedPhotos.map((p) => {
              const cmpIdx = photoCompareIds.indexOf(p.id);
              const isCmp = cmpIdx !== -1;
              return `
                <div class="photo-card${isCmp ? ' is-compare-selected' : ''}" data-photo-id="${esc(p.id)}">
                  ${isCmp ? `<span class="photo-compare-badge">${cmpIdx === 0 ? 'Photo 1' : 'Photo 2'}</span>` : ''}
                  ${!photoCompareMode ? `<button class="photo-del-btn" type="button" data-photo-del="${esc(p.id)}" aria-label="Delete photo">×</button>` : ''}
                  <img src="${p.dataUrl}" alt="${esc(p.label)}">
                  <div class="photo-meta">${esc(formatFitnessDate(p.date))} · ${esc(p.label)}</div>
                </div>
              `;
            }).join('')}</div>`
        }
      </div>
    `;
  }

  const EXPENSE_CATEGORIES = [
    'Food & Groceries',
    'Shopping',
    'Transport',
    'Bills & Utilities',
    'Fitness',
    'Entertainment',
    'Others'
  ];
  const INCOME_CATEGORIES = [
    'Salary',
    'Freelance',
    'Investments',
    'Gift / Bonus',
    'Other Income'
  ];
  const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function normalizeFinanceCategory(cat, type) {
    if (type === 'income') {
      if (INCOME_CATEGORIES.includes(cat)) return cat;
      if (cat === 'Income') return 'Salary';
      return 'Other Income';
    }
    if (EXPENSE_CATEGORIES.includes(cat)) return cat;
    if (cat === 'Food') return 'Food & Groceries';
    if (cat === 'General') return 'Others';
    return 'Others';
  }

  function syncFinanceDerived() {
    const fin = state.finance;
    if (!fin) return;
    if (!Array.isArray(fin.transactions)) fin.transactions = [];

    // Ensure active financeMonth has data if user hasn't picked one or default is empty
    const monthTotals = {};
    for (const t of fin.transactions) {
      const ym = String(t.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      if (!monthTotals[ym]) monthTotals[ym] = { income: 0, expenses: 0 };
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') monthTotals[ym].income += amt;
      else monthTotals[ym].expenses += amt;
    }

    // Build sorted months array from transactions (at least Jan..Jun 2027 if present)
    const keys = Object.keys(monthTotals).sort();
    fin.months = keys.map((ym) => {
      const mIdx = Math.max(0, Math.min(11, Number(ym.slice(5, 7)) - 1));
      return {
        ym,
        month: MONTH_NAMES_SHORT[mIdx],
        income: monthTotals[ym].income,
        expenses: monthTotals[ym].expenses
      };
    });

    const cur = monthTotals[financeMonth] || { income: 0, expenses: 0 };
    fin.spentThisMonth = cur.expenses;
  }

  function renderFinance() {
    syncFinanceDerived();
    const fin = state.finance;
    const budget = Math.max(0, Number(fin.monthlyBudget) || 0);
    const monthTxs = fin.transactions.filter((t) => String(t.date || '').startsWith(financeMonth));
    const monthExpenses = monthTxs
      .filter((t) => t.type !== 'income')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const monthIncome = monthTxs
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const remaining = budget - monthExpenses;
    const pct = budget > 0 ? Math.round((monthExpenses / budget) * 100) : 0;
    const barWidth = Math.min(100, Math.max(0, pct));
    const statusCls = pct > 100 ? 'over' : pct >= 80 ? 'near' : '';
    const warnHtml = pct > 100
      ? `<div class="fin-warn-pill over">Over budget by ${formatINR(Math.abs(remaining))}</div>`
      : pct >= 80
        ? `<div class="fin-warn-pill near">Approaching budget (${pct}% used)</div>`
        : '';

    const monthOptions = MONTH_NAMES_SHORT.map((mName, idx) => {
      const ym = `${YEAR}-${String(idx + 1).padStart(2, '0')}`;
      return `<option value="${ym}"${financeMonth === ym ? ' selected' : ''}>${mName} ${YEAR}</option>`;
    }).join('');

    // Chart data: monthly vs yearly
    const chartData = financeChartRange === 'yearly'
      ? [{
          ym: String(YEAR),
          month: `${YEAR} Total`,
          income: fin.months.reduce((s, m) => s + m.income, 0),
          expenses: fin.months.reduce((s, m) => s + m.expenses, 0)
        }]
      : fin.months;

    if (financeIeIdx >= chartData.length) financeIeIdx = -1;
    const ieSel = financeIeIdx >= 0 ? chartData[financeIeIdx] : null;

    if (financeSavIdx >= fin.months.length) financeSavIdx = -1;
    const savSel = financeSavIdx >= 0 ? fin.months[financeSavIdx] : null;
    const curNet = monthIncome - monthExpenses;
    const curSavPct = monthIncome > 0 ? Math.round((curNet / monthIncome) * 100) : 0;

    // Spending Categories breakdown for active month
    const catTotals = {};
    EXPENSE_CATEGORIES.forEach((c) => { catTotals[c] = 0; });
    monthTxs.filter((t) => t.type !== 'income').forEach((t) => {
      const norm = normalizeFinanceCategory(t.category, 'expense');
      catTotals[norm] = (catTotals[norm] || 0) + (Number(t.amount) || 0);
    });
    const activeCats = EXPENSE_CATEGORIES
      .map((c) => ({ name: c, amount: catTotals[c] || 0 }))
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    // Recent Transactions filtered & sorted newest first
    const sortedTxs = [...fin.transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const lastShopping = sortedTxs.find(
      (t) => t.type !== 'income' && normalizeFinanceCategory(t.category, 'expense') === 'Shopping'
    ) || null;
    const filteredTxs = sortedTxs.filter((t) => {
      if (financeTxFilter === 'income') return t.type === 'income';
      if (financeTxFilter === 'expense') return t.type !== 'income';
      return true;
    });
    const visibleTxs = financeTxShowAll ? filteredTxs : filteredTxs.slice(0, 5);

    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Monthly Spend</h2>
            <div style="display:flex;align-items:center;gap:8px;margin-top:4px;flex-wrap:wrap">
              <select class="fin-month-select" id="sel-finance-month" aria-label="Select month">${monthOptions}</select>
              <button class="secondary-btn small" id="btn-edit-budget">Budget: ${formatINR(budget)}</button>
            </div>
          </div>
          <button class="primary-btn small" id="btn-add-tx" style="white-space:nowrap">+ Add Entry</button>
        </div>

        <div class="fitness-stats-row">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Budget</span>
            <span class="fitness-stat-val">${formatINR(budget)}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Expenses</span>
            <span class="fitness-stat-val" style="color:var(--accent)">${formatINR(monthExpenses)}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Remaining</span>
            <span class="fitness-stat-val" style="color:${remaining < 0 ? '#b91c1c' : 'var(--primary)'}">
              ${remaining < 0 ? `-${formatINR(Math.abs(remaining))}` : formatINR(remaining)}
            </span>
          </div>
        </div>

        <div class="fitness-progress-wrap" style="margin-bottom:0">
          <div class="fitness-progress-head">
            <span>Budget utilization</span>
            <span>${pct}%</span>
          </div>
          <div class="fitness-progress-track">
            <div class="fitness-progress-fill ${statusCls}" style="width:${barWidth}%"></div>
          </div>
        </div>
        ${warnHtml}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Income vs Expenses</h2>
            <p class="muted-text"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--primary);margin-right:4px"></span>Income · <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-right:4px"></span>Expenses</p>
          </div>
          <div class="fin-seg-group" role="group" aria-label="Chart range">
            <button type="button" class="fin-seg-btn${financeChartRange === 'monthly' ? ' active' : ''}" data-ie-range="monthly">Monthly</button>
            <button type="button" class="fin-seg-btn${financeChartRange === 'yearly' ? ' active' : ''}" data-ie-range="yearly">Yearly</button>
          </div>
        </div>
        ${renderIncomeExpenseChartSvg(chartData, financeIeIdx)}
        ${ieSel ? `
          <div class="weight-selected-bar">
            <span><strong>${esc(ieSel.month)}</strong> · Income <strong style="color:var(--primary)">${formatINR(ieSel.income)}</strong> · Expenses <strong style="color:var(--accent)">${formatINR(ieSel.expenses)}</strong></span>
          </div>
        ` : '<p class="muted-text" style="font-size:11px;margin-top:6px">Tap or hover a bar to inspect exact amounts.</p>'}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Net Savings by Month</h2>
            <p class="muted-text">${MONTH_NAMES_SHORT[Number(financeMonth.slice(5, 7)) - 1]} ${YEAR}: ${formatINR(curNet)} (${curSavPct}% saved)</p>
          </div>
        </div>
        ${renderNetSavingsChartSvg(fin.months, financeSavIdx)}
        ${savSel ? `
          <div class="weight-selected-bar">
            <span><strong>${esc(savSel.month)}</strong> · Net Savings <strong style="color:var(--primary)">${formatINR(savSel.income - savSel.expenses)}</strong> (${savSel.income > 0 ? Math.round(((savSel.income - savSel.expenses) / savSel.income) * 100) : 0}%)</span>
          </div>
        ` : '<p class="muted-text" style="font-size:11px;margin-top:6px">Tap or hover a bar to see monthly savings & rate.</p>'}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Spending Categories</h2>
            <p class="muted-text">${MONTH_NAMES_SHORT[Number(financeMonth.slice(5, 7)) - 1]} ${YEAR} breakdown</p>
          </div>
        </div>
        ${activeCats.length === 0
          ? '<p class="muted-text">No expenses recorded for this month yet.</p>'
          : `<div class="fin-cat-list">
              ${activeCats.map((c) => {
                const share = monthExpenses > 0 ? Math.round((c.amount / monthExpenses) * 100) : 0;
                return `
                  <div class="fin-cat-row">
                    <div class="fin-cat-head">
                      <span>${esc(c.name)}</span>
                      <span><strong>${formatINR(c.amount)}</strong> <span class="muted-text">(${share}%)</span></span>
                    </div>
                    <div class="fin-cat-track">
                      <div class="fin-cat-fill" style="width:${share}%"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>Last Shopping</h2>
            <p class="muted-text">${lastShopping ? `Last shopped on ${esc(formatFitnessDate(lastShopping.date))}` : 'No shopping expenses recorded yet'}</p>
          </div>
          ${lastShopping ? `<button class="secondary-btn small" type="button" data-tx-edit="${esc(lastShopping.id)}">Edit</button>` : ''}
        </div>
        ${lastShopping ? `
          <div class="list-row" style="margin-bottom:0">
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;font-size:13.5px">${esc(lastShopping.title)}</div>
              <div class="muted-text">${esc(formatFitnessDate(lastShopping.date))} · Shopping</div>
            </div>
            <strong style="color:var(--accent);white-space:nowrap">-${formatINR(lastShopping.amount)}</strong>
          </div>
        ` : '<p class="muted-text">Add a Shopping expense to track when you last shopped.</p>'}
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Recent Transactions</h2><p class="muted-text">${filteredTxs.length} entries</p></div>
          <div class="fin-seg-group" role="group" aria-label="Filter transactions">
            <button type="button" class="fin-seg-btn${financeTxFilter === 'all' ? ' active' : ''}" data-tx-filter="all">All</button>
            <button type="button" class="fin-seg-btn${financeTxFilter === 'income' ? ' active' : ''}" data-tx-filter="income">Income</button>
            <button type="button" class="fin-seg-btn${financeTxFilter === 'expense' ? ' active' : ''}" data-tx-filter="expense">Expenses</button>
          </div>
        </div>
        <div style="margin-top:8px">
          ${visibleTxs.length === 0
            ? '<p class="muted-text">No matching transactions found.</p>'
            : visibleTxs.map((t) => `
              <div class="list-row">
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;font-size:13.5px">${esc(t.title)}</div>
                  <div class="muted-text">${esc(formatFitnessDate(t.date))} · ${esc(normalizeFinanceCategory(t.category, t.type))}</div>
                </div>
                <div class="fin-tx-actions">
                  <strong style="color:${t.type === 'income' ? 'var(--primary)' : 'var(--accent)'};white-space:nowrap">
                    ${t.type === 'income' ? '+' : '-'}${formatINR(t.amount)}
                  </strong>
                  <button class="secondary-btn small" type="button" data-tx-edit="${esc(t.id)}">Edit</button>
                  <button class="secondary-btn small" type="button" data-tx-del="${esc(t.id)}" aria-label="Delete ${esc(t.title)}">✕</button>
                </div>
              </div>
            `).join('')
          }
        </div>
        ${filteredTxs.length > 5 ? `
          <div style="margin-top:8px;display:flex;justify-content:center">
            <button class="secondary-btn small" id="btn-toggle-tx-all">${financeTxShowAll ? 'Show Less' : `Show More (${filteredTxs.length - 5} more)`}</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderYearInPixels() {
    const lenses = [
      ['mood', 'Mood'], ['habits', 'Habits'], ['fitness', 'Fitness'],
      ['learning', 'Learning'], ['spending', 'Spending']
    ];
    const dots = [];
    for (let i = 0; i < 365; i++) {
      const d = new Date(YEAR, 0, 1 + i);
      const key = toKey(d);
      const rec = getDay(key);
      let lvl = '';
      if (pixelLens === 'habits') {
        const c = rec.completed.length;
        lvl = c >= 7 ? 'v3' : c >= 4 ? 'v2' : c >= 1 ? 'v1' : '';
      } else if (pixelLens === 'mood') {
        lvl = rec.mood === 'energized' ? 'v4' : rec.mood === 'peaceful' ? 'v3' : rec.mood === 'steady' ? 'v2' : rec.mood ? 'v1' : '';
      } else if (pixelLens === 'fitness') {
        lvl = rec.fitness ? 'v3' : '';
      } else if (pixelLens === 'learning') {
        lvl = rec.learning >= 2 ? 'v3' : rec.learning === 1 ? 'v2' : '';
      } else if (pixelLens === 'spending') {
        lvl = rec.spending >= 3 ? 'v4' : rec.spending >= 1 ? 'v1' : '';
      }
      dots.push(`<button type="button" class="pixel-dot ${lvl}" title="${key}" data-pixel-key="${key}"></button>`);
    }

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>2027 Year in Pixels</h2><p class="muted-text">365 days · Tap any dot to open</p></div>
        </div>
        <div class="segmented" style="margin-bottom:12px">
          ${lenses.map(([id, lbl]) => `
            <button type="button" class="seg-btn${pixelLens === id ? ' active' : ''}" data-pixel-lens="${id}">${lbl}</button>
          `).join('')}
        </div>
        <div class="pixels-grid">${dots.join('')}</div>
      </div>
    `;
  }

  function renderAchievements() {
    const booksDone = state.books.filter((b) => b.status === 'Completed' || b.pagesRead >= b.totalPages).length;
    const badges = [
      { icon: '👣', name: 'First step', desc: 'Complete your first daily ritual', unlocked: Object.keys(state.days).length > 0 },
      { icon: '🌱', name: 'Seven strong', desc: '7-day habit streak', unlocked: state.streak.best >= 7 },
      { icon: '🔥', name: 'Unstoppable', desc: '30-day streak achieved', unlocked: state.streak.best >= 30 },
      { icon: '💯', name: 'Century', desc: '100-day streak achieved', unlocked: state.streak.best >= 100 },
      { icon: '🏋️', name: 'Fifty workouts', desc: 'Log 50+ workouts in 2027', unlocked: state.fitness.workoutsCount >= 50 },
      { icon: '📚', name: 'First book', desc: 'Finish your first book of 2027', unlocked: booksDone >= 1 }
    ];
    return `
      <div class="card">
        <h2>Achievement Cabinet</h2>
        <p class="muted-text" style="margin-bottom:12px">${badges.filter((b) => b.unlocked).length} of ${badges.length} unlocked</p>
        <div class="grid-2 responsive-1">
          ${badges.map((b) => `
            <div class="badge-card ${b.unlocked ? 'unlocked' : 'locked'}">
              <span class="badge-icon">${b.icon}</span>
              <div>
                <div style="font-weight:700;font-size:14px">${esc(b.name)}</div>
                <div class="muted-text">${esc(b.desc)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function renderCalendar() {
    const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const first = new Date(YEAR, calendarMonth, 1).getDay();
    const daysInM = new Date(YEAR, calendarMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push('<div class="cal-cell empty"></div>');
    for (let d = 1; d <= daysInM; d++) {
      const k = `${YEAR}-${pad2(calendarMonth + 1)}-${pad2(d)}`;
      const ratio = state.habits.length ? getDay(k).completed.length / state.habits.length : 0;
      const lvl = ratio >= 1 ? 'l4' : ratio >= 0.7 ? 'l3' : ratio >= 0.35 ? 'l2' : ratio > 0 ? 'l1' : '';
      cells.push(`<button type="button" class="cal-cell ${lvl}" data-cal-day="${k}">${d}</button>`);
    }
    return `
      <div class="card">
        <div class="card-head">
          <button class="icon-btn" id="cal-prev">‹</button>
          <h2>${MONTHS[calendarMonth]} 2027</h2>
          <button class="icon-btn" id="cal-next">›</button>
        </div>
        <div class="weekdays-row"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>
        <div class="month-grid">${cells.join('')}</div>
      </div>
    `;
  }

  const SKILL_CATEGORIES = ['Frontend', 'Backend', 'System Design', 'UI/UX Design', 'Data & AI', 'Career', 'Other'];
  const SKILL_STATUSES = ['Not Started', 'Learning', 'In Progress', 'Completed'];
  const PROJECT_STATUSES = ['Planned', 'In Progress', 'Completed'];
  const RESOURCE_TYPES = ['Courses', 'YouTube videos', 'Documentation', 'Books', 'Articles'];

  function ensureCareerData() {
    if (!Array.isArray(state.career)) state.career = [];
    if (!Array.isArray(state.studyLogs)) state.studyLogs = [];
    if (!Array.isArray(state.careerProjects)) state.careerProjects = [];
    state.career.forEach((c) => {
      if (!c.status || c.status === 'Active') c.status = 'Learning';
      if (!SKILL_STATUSES.includes(c.status)) c.status = 'Learning';
      if (typeof c.progress !== 'number') {
        c.progress = c.status === 'Completed' ? 100 : (c.targetHours > 0 ? Math.min(100, Math.round(((Number(c.hours) || 0) / c.targetHours) * 100)) : 40);
      }
      if (!c.category) c.category = 'Career';
      if (!Array.isArray(c.resources)) c.resources = [];
      c.hours = Math.round((Number(c.hours) || 0) * 10) / 10;
    });
  }

  function formatStudyDuration(mins) {
    const m = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return `${rem}m`;
    if (rem === 0) return `${h}h`;
    return `${h}h ${rem}m`;
  }

  function computeStudyStreak(logs) {
    if (!logs || logs.length === 0) return 0;
    const dateSet = new Set(logs.map((l) => String(l.date || '')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    if (dateSet.size === 0) return 0;
    const sortedDates = [...dateSet].sort();
    const latest = sortedDates[sortedDates.length - 1];
    let streak = 0;
    let cur = parseKey(latest);
    while (dateSet.has(toKey(cur))) {
      streak += 1;
      cur = addDays(cur, -1);
    }
    return streak;
  }

  function renderCareer() {
    ensureCareerData();
    const skills = state.career;
    const logs = [...state.studyLogs].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const projects = state.careerProjects;

    const activeGoals = skills.filter((s) => s.status === 'Learning' || s.status === 'In Progress').length;
    const completedSkills = skills.filter((s) => s.status === 'Completed').length;
    const activeYm = selectedKey.slice(0, 7);
    const monthMinutes = logs
      .filter((l) => String(l.date || '').startsWith(activeYm))
      .reduce((sum, l) => sum + (Number(l.minutes) || 0), 0);
    const monthHoursText = `${(monthMinutes / 60).toFixed(1).replace(/\.0$/, '')}h`;
    const studyStreak = computeStudyStreak(logs);

    const skillById = {};
    skills.forEach((s) => { skillById[s.id] = s; });

    const toLearn = skills.filter((s) => s.status === 'Not Started');
    const learningNow = skills.filter((s) => s.status === 'Learning' || s.status === 'In Progress');
    const doneSkills = skills.filter((s) => s.status === 'Completed');

    const elapsedSec = studyTimerStart ? Math.max(0, Math.floor((Date.now() - studyTimerStart) / 1000)) : 0;
    const timerText = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>Learning Overview</h2><p class="muted-text">2027 personal growth</p></div>
        </div>
        <div class="learn-overview-grid">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Active Goals</span>
            <span class="fitness-stat-val">${activeGoals}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">This Month</span>
            <span class="fitness-stat-val">${monthHoursText}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Completed</span>
            <span class="fitness-stat-val">${completedSkills}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Study Streak</span>
            <span class="fitness-stat-val">${studyStreak} ${studyStreak === 1 ? 'day' : 'days'}</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>My Learning Goals</h2><p class="muted-text">${skills.length} skills tracked</p></div>
          <button class="primary-btn small" id="btn-add-skill">+ Add Skill</button>
        </div>
        ${skills.length === 0
          ? '<p class="muted-text">No learning goals yet. Tap "+ Add Skill" to add your first skill.</p>'
          : skills.map((s) => {
              const pct = Math.max(0, Math.min(100, Math.round(Number(s.progress) || 0)));
              const resCount = (s.resources || []).length;
              return `
                <div class="learn-skill-card">
                  <div class="learn-skill-top">
                    <div style="min-width:0;flex:1">
                      <strong style="font-size:14.5px">${esc(s.title)}</strong>
                      ${s.description ? `<div class="muted-text" style="margin-top:2px">${esc(s.description)}</div>` : ''}
                    </div>
                    <select class="learn-status-select" data-skill-status="${esc(s.id)}" aria-label="Status for ${esc(s.title)}">
                      ${SKILL_STATUSES.map((st) => `<option value="${st}"${s.status === st ? ' selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </div>
                  <div class="learn-skill-meta">
                    <span class="learn-pill">${esc(s.category || 'Career')}</span>
                    <span>${s.hours}h${s.targetHours ? ` / ${s.targetHours}h` : ''} studied</span>
                    ${s.targetDate ? `<span>· Target ${esc(formatFitnessDate(s.targetDate))}</span>` : ''}
                  </div>
                  <div class="fitness-progress-wrap" style="margin-top:8px;margin-bottom:8px">
                    <div class="fitness-progress-head">
                      <span>Progress</span>
                      <span>${pct}%</span>
                    </div>
                    <div class="fitness-progress-track">
                      <div class="fitness-progress-fill" style="width:${pct}%"></div>
                    </div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                    <button class="secondary-btn small" type="button" data-skill-detail="${esc(s.id)}">Resources (${resCount})</button>
                    <div style="display:flex;gap:6px">
                      <button class="secondary-btn small" type="button" data-skill-edit="${esc(s.id)}">Edit</button>
                      <button class="secondary-btn small" type="button" data-skill-del="${esc(s.id)}" aria-label="Delete ${esc(s.title)}">✕</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Study Tracker</h2><p class="muted-text">Log sessions &amp; build consistency</p></div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            ${studyTimerStart
              ? `<span class="learn-timer-pill" id="study-timer-display">${timerText}</span>
                 <button class="secondary-btn small" type="button" id="btn-study-timer">Stop Study</button>`
              : `<button class="secondary-btn small" type="button" id="btn-study-timer">Start Study</button>`
            }
            <button class="primary-btn small" type="button" id="btn-log-study">+ Log Study</button>
          </div>
        </div>
        ${logs.length === 0
          ? '<p class="muted-text">No study sessions logged yet.</p>'
          : `<div style="margin-top:6px">
              ${logs.slice(0, 5).map((l) => {
                const sk = skillById[l.skillId];
                return `
                  <div class="list-row">
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:700;font-size:13px">${esc(sk ? sk.title : 'Skill')}</div>
                      <div class="muted-text">${esc(formatFitnessDate(l.date))}${l.note ? ` · ${esc(l.note)}` : ''}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px">
                      <strong style="color:var(--primary)">${formatStudyDuration(l.minutes)}</strong>
                      <button class="secondary-btn small" type="button" data-study-del="${esc(l.id)}" aria-label="Delete study log">✕</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>`
        }
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Learning Roadmap</h2><p class="muted-text">Move goals across stages</p></div>
        </div>
        <div class="learn-roadmap-grid">
          <div class="learn-roadmap-col">
            <h3>To Learn (${toLearn.length})</h3>
            ${toLearn.length === 0 ? '<p class="muted-text" style="font-size:11px">Nothing queued</p>' : toLearn.map((s) => `
              <div class="learn-roadmap-item">
                <div style="font-weight:700;margin-bottom:4px">${esc(s.title)}</div>
                <button class="secondary-btn small" type="button" data-roadmap-move="${esc(s.id)}" data-roadmap-to="Learning">Start →</button>
              </div>
            `).join('')}
          </div>
          <div class="learn-roadmap-col">
            <h3>Currently Learning (${learningNow.length})</h3>
            ${learningNow.length === 0 ? '<p class="muted-text" style="font-size:11px">No active skills</p>' : learningNow.map((s) => `
              <div class="learn-roadmap-item">
                <div style="font-weight:700;margin-bottom:4px">${esc(s.title)}</div>
                <div style="display:flex;gap:4px;flex-wrap:wrap">
                  <button class="secondary-btn small" type="button" data-roadmap-move="${esc(s.id)}" data-roadmap-to="Not Started">← Queue</button>
                  <button class="secondary-btn small" type="button" data-roadmap-move="${esc(s.id)}" data-roadmap-to="Completed">Done ✓</button>
                </div>
              </div>
            `).join('')}
          </div>
          <div class="learn-roadmap-col">
            <h3>Completed (${doneSkills.length})</h3>
            ${doneSkills.length === 0 ? '<p class="muted-text" style="font-size:11px">None completed yet</p>' : doneSkills.map((s) => `
              <div class="learn-roadmap-item">
                <div style="font-weight:700;margin-bottom:4px">${esc(s.title)}</div>
                <button class="secondary-btn small" type="button" data-roadmap-move="${esc(s.id)}" data-roadmap-to="In Progress">← Reopen</button>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Projects &amp; Portfolio</h2><p class="muted-text">Practical builds &amp; case studies</p></div>
          <button class="primary-btn small" type="button" id="btn-add-project">+ Add Project</button>
        </div>
        ${projects.length === 0
          ? '<p class="muted-text">No projects yet. Document portfolio builds or practical assignments here.</p>'
          : projects.map((p) => {
              const sk = skillById[p.skillId];
              return `
                <div class="learn-skill-card">
                  <div class="learn-skill-top">
                    <div style="min-width:0;flex:1">
                      <strong style="font-size:14px">${esc(p.title)}</strong>
                      ${p.description ? `<div class="muted-text" style="margin-top:2px">${esc(p.description)}</div>` : ''}
                    </div>
                    <span class="habit-badge">${esc(p.status)}</span>
                  </div>
                  <div class="learn-skill-meta" style="justify-content:space-between">
                    <span>${sk ? `Skill: ${esc(sk.title)}` : 'General project'}</span>
                    <div style="display:flex;gap:6px;align-items:center">
                      ${p.url ? `<a class="secondary-btn small" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">Open ↗</a>` : ''}
                      <button class="secondary-btn small" type="button" data-proj-edit="${esc(p.id)}">Edit</button>
                      <button class="secondary-btn small" type="button" data-proj-del="${esc(p.id)}" aria-label="Delete ${esc(p.title)}">✕</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>
    `;
  }

  const BOOK_STATUSES = ['Want to Read', 'Currently Reading', 'Completed'];
  const MOOD_OPTIONS = [
    { key: 'Happy', icon: '😊', label: 'Happy' },
    { key: 'Calm', icon: '😌', label: 'Calm' },
    { key: 'Focused', icon: '🎯', label: 'Focused' },
    { key: 'Energized', icon: '⚡', label: 'Energized' },
    { key: 'Tired', icon: '😴', label: 'Tired' },
    { key: 'Low', icon: '🌧️', label: 'Low' }
  ];
  const JOURNAL_PROMPTS = [
    'What made today special?',
    'What am I grateful for?',
    'What did I learn today?',
    'What could I have done better?'
  ];
  const ONE_PERCENT_CATS = ['Personal', 'Health', 'Career', 'Lifestyle'];

  function moodIconFor(moodName) {
    const found = MOOD_OPTIONS.find((m) => m.key.toLowerCase() === String(moodName || '').toLowerCase());
    return found ? found.icon : '•';
  }

  function renderReading() {
    if (!Array.isArray(state.books)) state.books = [];
    if (typeof state.readingGoal !== 'number') state.readingGoal = 12;
    const books = state.books.map((b) => {
      const status = b.status === 'Reading' ? 'Currently Reading' : (BOOK_STATUSES.includes(b.status) ? b.status : 'Want to Read');
      b.status = status;
      return b;
    });
    const completedCount = books.filter((b) => b.status === 'Completed').length;
    const totalPagesRead = books.reduce((s, b) => s + (Number(b.pagesRead) || 0), 0);
    const goal = Math.max(1, Number(state.readingGoal) || 12);
    const goalPct = Math.min(100, Math.round((completedCount / goal) * 100));

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>2027 Reading Tracker</h2><p class="muted-text">Books, pages &amp; favourite takeaways</p></div>
          <div style="display:flex;gap:6px;align-items:center">
            <button class="secondary-btn small" id="btn-reading-goal">Goal: ${goal} books</button>
            <button class="primary-btn small" id="btn-add-book">+ Add Book</button>
          </div>
        </div>
        <div class="fitness-stats-row">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Completed</span>
            <span class="fitness-stat-val">${completedCount} / ${goal}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Pages Read</span>
            <span class="fitness-stat-val">${totalPagesRead.toLocaleString('en-IN')}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Annual Goal</span>
            <span class="fitness-stat-val">${goalPct}%</span>
          </div>
        </div>
        <div class="fitness-progress-wrap" style="margin-bottom:0">
          <div class="fitness-progress-track">
            <div class="fitness-progress-fill" style="width:${goalPct}%"></div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>My Books</h2><p class="muted-text">${books.length} books in library</p></div>
        </div>
        ${books.length === 0
          ? '<p class="muted-text">No books yet. Tap "+ Add Book" to start your 2027 reading list.</p>'
          : books.map((b) => {
              const total = Math.max(1, Number(b.totalPages) || 1);
              const read = Math.max(0, Math.min(total, Number(b.pagesRead) || 0));
              const pct = Math.round((read / total) * 100);
              const initial = esc((b.title || 'B').trim().charAt(0).toUpperCase());
              return `
                <div class="book-card">
                  <div class="book-cover-thumb">
                    ${b.coverUrl ? `<img src="${esc(b.coverUrl)}" alt="${esc(b.title)}">` : initial}
                  </div>
                  <div style="min-width:0;flex:1">
                    <div class="learn-skill-top">
                      <div style="min-width:0;flex:1">
                        <strong style="font-size:14.5px">${esc(b.title)}</strong>
                        <div class="muted-text">${esc(b.author || 'Unknown author')}</div>
                      </div>
                      <select class="learn-status-select" data-book-status="${esc(b.id)}" aria-label="Status for ${esc(b.title)}">
                        ${BOOK_STATUSES.map((st) => `<option value="${st}"${b.status === st ? ' selected' : ''}>${st}</option>`).join('')}
                      </select>
                    </div>
                    <div class="fitness-progress-wrap" style="margin-top:8px;margin-bottom:6px">
                      <div class="fitness-progress-head">
                        <span>${read} / ${total} pages</span>
                        <span>${pct}%</span>
                      </div>
                      <div class="fitness-progress-track">
                        <div class="fitness-progress-fill" style="width:${pct}%"></div>
                      </div>
                    </div>
                    ${b.quote ? `<div class="book-quote">“${esc(b.quote)}”</div>` : ''}
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px">
                      <button class="secondary-btn small" type="button" data-book-page="${esc(b.id)}">Update Page</button>
                      <div style="display:flex;gap:6px">
                        <button class="secondary-btn small" type="button" data-book-edit="${esc(b.id)}">Edit</button>
                        <button class="secondary-btn small" type="button" data-book-del="${esc(b.id)}" aria-label="Delete ${esc(b.title)}">✕</button>
                      </div>
                    </div>
                  </div>
                </div>
              `;
            }).join('')
        }
      </div>
    `;
  }

  function renderMoodEnergy() {
    const rec = ensureDay(selectedKey);
    const curMood = rec.mood || '';
    const curEnergy = Number(rec.energy) || 0;
    const curNote = rec.moodNote || '';

    const ym = selectedKey.slice(0, 7);
    const monthEntries = Object.entries(state.days).filter(([k, d]) => k.startsWith(ym) && (d.mood || d.energy));
    const energyEntries = monthEntries.filter(([, d]) => Number(d.energy) > 0);
    const avgEnergy = energyEntries.length
      ? (energyEntries.reduce((s, [, d]) => s + Number(d.energy), 0) / energyEntries.length).toFixed(1)
      : '—';
    const moodCounts = {};
    monthEntries.forEach(([, d]) => {
      if (d.mood) moodCounts[d.mood] = (moodCounts[d.mood] || 0) + 1;
    });
    const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0];

    const endDate = parseKey(selectedKey);
    const weekDays = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(endDate, -i);
      const k = toKey(d);
      const dr = state.days[k] || {};
      weekDays.push({
        key: k,
        dayName: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        mood: dr.mood || '',
        energy: dr.energy || 0
      });
    }

    const selD = parseKey(selectedKey);
    const year = selD.getFullYear();
    const month = selD.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const calCells = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dr = state.days[k] || {};
      calCells.push(`
        <button type="button" class="mood-cal-cell${k === selectedKey ? ' active' : ''}" data-mood-day="${k}" title="${k}${dr.mood ? ` · ${dr.mood}` : ''}">
          <span>${day}</span>
          <span>${dr.mood ? moodIconFor(dr.mood) : ''}</span>
        </button>
      `);
    }

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>Daily Check-In</h2><p class="muted-text">${formatFitnessDate(selectedKey)}</p></div>
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--muted)">How are you feeling?</div>
        <div class="mood-pills">
          ${MOOD_OPTIONS.map((m) => `
            <button type="button" class="mood-pill-btn${curMood === m.key ? ' active' : ''}" data-mood-pick="${m.key}">
              ${m.icon} ${m.label}
            </button>
          `).join('')}
        </div>
        <div style="font-size:12px;font-weight:700;color:var(--muted)">Energy Level (1–5)</div>
        <div class="energy-circles">
          ${[1, 2, 3, 4, 5].map((n) => `
            <button type="button" class="energy-circle-btn${curEnergy === n ? ' active' : ''}" data-energy-pick="${n}">${n}</button>
          `).join('')}
        </div>
        <form id="f-mood-note" style="display:flex;gap:8px;align-items:center">
          <input class="text-input" id="inp-mood-note" placeholder="What's on your mind today?" value="${esc(curNote)}">
          <button class="primary-btn small" type="submit" style="white-space:nowrap">Save</button>
        </form>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Monthly Summary &amp; Weekly Trend</h2><p class="muted-text">${MONTH_NAMES_SHORT[month]} ${year}</p></div>
        </div>
        <div class="fitness-stats-row" style="grid-template-columns:1fr 1fr">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Average Energy</span>
            <span class="fitness-stat-val">${avgEnergy}${avgEnergy !== '—' ? ' / 5' : ''}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Most Frequent Mood</span>
            <span class="fitness-stat-val">${topMood ? `${moodIconFor(topMood[0])} ${esc(topMood[0])}` : '—'}</span>
          </div>
        </div>
        <div class="mood-week-strip">
          ${weekDays.map((wd) => `
            <div class="mood-week-cell">
              <div class="muted-text">${wd.dayName}</div>
              <div style="font-size:16px;margin:2px 0">${wd.mood ? moodIconFor(wd.mood) : '·'}</div>
              <div style="font-weight:700;color:var(--primary)">${wd.energy ? `${wd.energy}/5` : '—'}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Mood Calendar</h2><p class="muted-text">${MONTH_NAMES_SHORT[month]} ${year} · Tap a day to view or log</p></div>
        </div>
        <div class="mood-cal-grid">${calCells.join('')}</div>
      </div>
    `;
  }

  function ensureJournalEntries() {
    if (!Array.isArray(state.journalEntries)) state.journalEntries = [];
    const existingDates = new Set(state.journalEntries.map((j) => j.date));
    Object.entries(state.days).forEach(([k, d]) => {
      if (d && d.oneLine && !existingDates.has(k)) {
        state.journalEntries.push({ id: `j-${k}`, date: k, prompt: '', text: d.oneLine });
        existingDates.add(k);
      }
    });
  }

  function renderJournal() {
    ensureJournalEntries();
    const q = journalSearch.trim().toLowerCase();
    const sorted = [...state.journalEntries].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const filtered = q
      ? sorted.filter((j) =>
          String(j.text || '').toLowerCase().includes(q) ||
          String(j.prompt || '').toLowerCase().includes(q) ||
          String(j.date || '').includes(q) ||
          formatFitnessDate(j.date).toLowerCase().includes(q)
        )
      : sorted;

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>Journal</h2><p class="muted-text">A quiet space to reflect on ${formatFitnessDate(selectedKey)}</p></div>
          <button class="primary-btn small" id="btn-toggle-journal-write" style="white-space:nowrap">${journalComposerOpen ? 'Close' : "Write Today's Entry"}</button>
        </div>
        ${journalComposerOpen ? `
          <form class="form-stack" id="f-journal-write" style="margin-top:6px">
            <div class="muted-text" style="font-size:12px">Date: <strong>${formatFitnessDate(selectedKey)}</strong></div>
            <div class="prompt-chips">
              ${JOURNAL_PROMPTS.map((pr) => `<button type="button" class="prompt-chip" data-journal-prompt="${esc(pr)}">${esc(pr)}</button>`).join('')}
            </div>
            <input type="hidden" id="j-prompt" value="">
            <textarea class="journal-textarea" id="j-text" placeholder="Write freely about your day..." required></textarea>
            <button class="primary-btn" type="submit">Save Entry</button>
          </form>
        ` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <div><h2>Previous Entries</h2><p class="muted-text">${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}</p></div>
        </div>
        <input class="text-input" id="inp-journal-search" type="search" placeholder="Search by keyword or date..." value="${esc(journalSearch)}" style="margin-bottom:10px">
        ${filtered.length === 0
          ? '<p class="muted-text">No journal entries found.</p>'
          : filtered.map((j, idx) => `
            <details class="journal-entry-card"${idx === 0 && !q ? ' open' : ''}>
              <summary>
                <div style="min-width:0;flex:1">
                  <strong>${esc(formatFitnessDate(j.date))}</strong>
                  <div class="muted-text" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${j.prompt ? `${esc(j.prompt)} — ` : ''}${esc(j.text)}</div>
                </div>
                <span class="muted-text" style="font-size:11px">▼</span>
              </summary>
              <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
                ${j.prompt ? `<div class="muted-text" style="font-size:11px;margin-bottom:4px">${esc(j.prompt)}</div>` : ''}
                <div style="white-space:pre-wrap;font-size:13.5px;line-height:1.55">${esc(j.text)}</div>
                <div style="display:flex;justify-content:flex-end;gap:6px;margin-top:8px">
                  <button class="secondary-btn small" type="button" data-journal-edit="${esc(j.id)}">Edit</button>
                  <button class="secondary-btn small" type="button" data-journal-del="${esc(j.id)}">Delete</button>
                </div>
              </div>
            </details>
          `).join('')
        }
      </div>
    `;
  }

  function renderOnePercent() {
    if (!Array.isArray(state.onePercent)) state.onePercent = [];
    const items = [...state.onePercent].sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const dateSet = new Set(items.map((x) => x.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    let streak = 0;
    if (dateSet.size > 0) {
      const latest = [...dateSet].sort().pop();
      let cur = parseKey(latest);
      while (dateSet.has(toKey(cur))) {
        streak += 1;
        cur = addDays(cur, -1);
      }
    }
    const weekStart = toKey(addDays(parseKey(selectedKey), -6));
    const weekCount = items.filter((x) => x.date >= weekStart && x.date <= selectedKey).length;

    const selD = parseKey(selectedKey);
    const year = selD.getFullYear();
    const month = selD.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const calCells = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const has = dateSet.has(k);
      calCells.push(`<div class="mood-cal-cell${has ? ' done' : ''}" title="${k}">${day}${has ? '<span>✓</span>' : ''}</div>`);
    }

    return `
      <div class="card">
        <div class="card-head">
          <div><h2>1% Better</h2><p class="muted-text">Small daily micro-improvements</p></div>
        </div>
        <form class="form-stack" id="f-one-percent">
          <input class="text-input" id="op-text" placeholder="What is one thing I improved today?" required>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <select class="text-input" id="op-cat" style="flex:1;min-width:120px">
              ${ONE_PERCENT_CATS.map((c) => `<option value="${c}">${c}</option>`).join('')}
            </select>
            <input class="text-input" id="op-date" type="date" value="${selectedKey}" style="flex:1;min-width:130px" required>
            <button class="primary-btn small" type="submit" style="white-space:nowrap">Log 1%</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="fitness-stats-row">
          <div class="fitness-stat">
            <span class="fitness-stat-label">Current Streak</span>
            <span class="fitness-stat-val">${streak} ${streak === 1 ? 'day' : 'days'}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">Total Logged</span>
            <span class="fitness-stat-val">${items.length}</span>
          </div>
          <div class="fitness-stat">
            <span class="fitness-stat-label">This Week</span>
            <span class="fitness-stat-val">${weekCount}</span>
          </div>
        </div>
        <div class="muted-text" style="font-size:11px;margin-bottom:4px">${MONTH_NAMES_SHORT[month]} ${year} Consistency</div>
        <div class="mood-cal-grid">${calCells.join('')}</div>
      </div>

      <div class="card">
        <div class="card-head"><h2>Improvement Log</h2><p class="muted-text">${items.length} entries</p></div>
        ${items.length === 0
          ? '<p class="muted-text">Log your first 1% improvement above.</p>'
          : items.map((x) => `
            <div class="list-row">
              <div style="min-width:0;flex:1">
                <div style="font-weight:700;font-size:13.5px">${esc(x.text)}</div>
                <div class="muted-text">${esc(formatFitnessDate(x.date))} · <span class="learn-pill">${esc(x.category || 'Personal')}</span></div>
              </div>
              <div style="display:flex;gap:6px">
                <button class="secondary-btn small" type="button" data-op-edit="${esc(x.id)}">Edit</button>
                <button class="secondary-btn small" type="button" data-op-del="${esc(x.id)}">✕</button>
              </div>
            </div>
          `).join('')
        }
      </div>
    `;
  }

  function getWeekInfoForDate(dateKey) {
    const d = parseKey(dateKey);
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const dayOfYear = Math.floor((d - jan1) / 86400000);
    const weekNum = Math.floor(dayOfYear / 7) + 1;
    const start = addDays(jan1, (weekNum - 1) * 7);
    const end = addDays(start, 6);
    const label = `Week ${weekNum} · ${formatFitnessDate(toKey(start))} – ${formatFitnessDate(toKey(end))}`;
    return { weekNum, startKey: toKey(start), endKey: toKey(end), label };
  }

  function renderWeeklyReflection() {
    if (!Array.isArray(state.reflections)) state.reflections = [];
    const wk = getWeekInfoForDate(selectedKey);

    let habitChecks = 0;
    const totalPossible = state.habits.length * 7;
    let cur = parseKey(wk.startKey);
    for (let i = 0; i < 7; i++) {
      const k = toKey(cur);
      const rec = state.days[k];
      if (rec && Array.isArray(rec.completed)) habitChecks += rec.completed.length;
      cur = addDays(cur, 1);
    }
    const compPct = totalPossible > 0 ? Math.min(100, Math.round((habitChecks / totalPossible) * 100)) : 0;

    const existingThisWeek = state.reflections.find((r) => r.weekStart === wk.startKey) || null;
    const curRating = existingThisWeek ? (Number(existingThisWeek.rating) || 4) : 4;
    const sortedRefs = [...state.reflections].sort((a, b) => String(b.weekStart || b.week || '').localeCompare(String(a.weekStart || a.week || '')));

    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Weekly Reflection</h2>
            <p class="muted-text">${esc(wk.label)}</p>
          </div>
          <span class="habit-badge">${compPct}% habits done</span>
        </div>
        <form class="form-stack" id="f-weekly-ref">
          <label>Wins — What went well this week?</label>
          <textarea class="journal-textarea" id="wr-wins" style="min-height:66px" placeholder="Celebrate your wins..." required>${existingThisWeek ? esc(existingThisWeek.wins || '') : ''}</textarea>
          <label>Lessons — What did I learn?</label>
          <textarea class="journal-textarea" id="wr-lesson" style="min-height:66px" placeholder="Key takeaways or insights..." required>${existingThisWeek ? esc(existingThisWeek.lesson || '') : ''}</textarea>
          <label>Next Focus — What should I improve next week?</label>
          <textarea class="journal-textarea" id="wr-focus" style="min-height:66px" placeholder="One clear priority for next week..." required>${existingThisWeek ? esc(existingThisWeek.focus || '') : ''}</textarea>
          <div>
            <div style="font-size:12px;font-weight:700;color:var(--muted)">Weekly Satisfaction (1–5)</div>
            <div class="energy-circles" id="wr-rating-group">
              ${[1, 2, 3, 4, 5].map((n) => `
                <button type="button" class="energy-circle-btn${curRating === n ? ' active' : ''}" data-wr-rate="${n}">${n}</button>
              `).join('')}
            </div>
            <input type="hidden" id="wr-rating" value="${curRating}">
          </div>
          <button class="primary-btn" type="submit">${existingThisWeek ? 'Update Week Reflection' : 'Save Weekly Reflection'}</button>
        </form>
      </div>

      <div class="card">
        <div class="card-head"><h2>Previous Reflections</h2><p class="muted-text">${sortedRefs.length} saved</p></div>
        ${sortedRefs.length === 0
          ? '<p class="muted-text">No weekly reflections saved yet.</p>'
          : sortedRefs.map((r) => `
            <div class="learn-skill-card">
              <div class="learn-skill-top">
                <div>
                  <strong>${esc(r.week)}</strong>
                  ${r.rating ? `<span class="learn-pill" style="margin-left:6px">${r.rating}/5</span>` : ''}
                </div>
                <div style="display:flex;gap:6px">
                  <button class="secondary-btn small" type="button" data-wr-edit="${esc(r.id)}">Edit</button>
                  <button class="secondary-btn small" type="button" data-wr-del="${esc(r.id)}">✕</button>
                </div>
              </div>
              <div class="muted-text" style="margin-top:6px"><strong>Wins:</strong> ${esc(r.wins)}</div>
              <div class="muted-text" style="margin-top:3px"><strong>Lessons:</strong> ${esc(r.lesson)}</div>
              <div class="muted-text" style="margin-top:3px"><strong>Next Focus:</strong> ${esc(r.focus)}</div>
            </div>
          `).join('')
        }
      </div>
    `;
  }

  const MEMORY_MOODS = ['Moment', 'Milestone', 'Travel', 'Family & Friends', 'Quiet Joy', 'Grateful'];
  const DREAM_CATEGORIES = ['Health', 'Lifestyle', 'Travel', 'Career', 'Creative', 'Personal', 'Vision'];

  function dreamIconFor(tag) {
    const t = String(tag || '').toLowerCase();
    if (t.includes('health') || t.includes('fit')) return '🏃';
    if (t.includes('life') || t.includes('calm') || t.includes('home')) return '🌿';
    if (t.includes('travel') || t.includes('trip')) return '✈️';
    if (t.includes('career') || t.includes('work')) return '💼';
    if (t.includes('create') || t.includes('art')) return '🎨';
    return '✨';
  }

  function renderMemories() {
    if (!Array.isArray(state.memories)) state.memories = [];
    const sorted = [...state.memories].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Memories</h2>
            <p class="muted-text">Moments worth keeping in ${YEAR} · ${sorted.length} ${sorted.length === 1 ? 'memory' : 'memories'}</p>
          </div>
          <button class="primary-btn small" id="btn-add-memory" type="button">+ Add Memory</button>
        </div>
        ${sorted.length === 0
          ? '<p class="muted-text">No memories saved yet. Tap "+ Add Memory" to preserve a meaningful moment from 2027.</p>'
          : `<div class="memory-list">
              ${sorted.map((m) => `
                <article class="memory-card interactive-tile" data-collection="memories" data-item-id="${esc(m.id)}">
                  <button class="tile-delete-x" type="button" aria-label="Delete ${esc(m.title)}">✕</button>
                  <div class="memory-card-head">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <span class="memory-date-pill">${esc(formatFitnessDate(m.date))}</span>
                      ${m.mood ? `<span class="habit-badge">${esc(m.mood)}</span>` : ''}
                    </div>
                    <div style="display:flex;gap:6px">
                      <button class="secondary-btn small" type="button" data-mem-edit="${esc(m.id)}">Edit</button>
                      <button class="secondary-btn small" type="button" data-mem-del="${esc(m.id)}" aria-label="Delete ${esc(m.title)}">✕</button>
                    </div>
                  </div>
                  <h3 class="memory-title">${esc(m.title)}</h3>
                  ${m.note ? `<div class="memory-note">${esc(m.note)}</div>` : ''}
                  ${m.photoDataUrl ? `<img class="memory-photo" src="${m.photoDataUrl}" alt="${esc(m.title)}">` : ''}
                </article>
              `).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderDreamBoard() {
    if (!Array.isArray(state.dreams)) state.dreams = [];
    const dreams = state.dreams;
    return `
      <div class="card">
        <div class="card-head">
          <div>
            <h2>Dream Board</h2>
            <p class="muted-text">Vision &amp; aspirations · ${dreams.length} ${dreams.length === 1 ? 'dream' : 'dreams'}</p>
          </div>
          <button class="primary-btn small" id="btn-add-dream" type="button">+ Add Dream</button>
        </div>
        ${dreams.length === 0
          ? '<p class="muted-text">Your vision board is empty. Tap "+ Add Dream" to capture an aspiration for 2027.</p>'
          : `<div class="dream-grid">
              ${dreams.map((d) => `
                <article class="dream-card interactive-tile" data-collection="dreams" data-item-id="${esc(d.id)}">
                  <button class="tile-delete-x" type="button" aria-label="Delete ${esc(d.title)}">✕</button>
                  <div class="dream-card-top">
                    <span class="dream-icon-badge" aria-hidden="true">${dreamIconFor(d.tag)}</span>
                    <span class="habit-badge">${esc(d.tag || 'Vision')}</span>
                  </div>
                  <div>
                    <div class="dream-title">${esc(d.title)}</div>
                    ${d.note ? `<div class="dream-note" style="margin-top:4px">${esc(d.note)}</div>` : ''}
                  </div>
                  <div class="dream-card-foot">
                    <span class="muted-text" style="font-size:11px">2027 Vision</span>
                    <div style="display:flex;gap:6px">
                      <button class="secondary-btn small" type="button" data-dream-edit="${esc(d.id)}">Edit</button>
                      <button class="secondary-btn small" type="button" data-dream-del="${esc(d.id)}" aria-label="Delete ${esc(d.title)}">✕</button>
                    </div>
                  </div>
                </article>
              `).join('')}
            </div>`
        }
      </div>
    `;
  }

  function renderSimpleListSection(title, subtitle, items, addLabel, addHandlerName, rowRenderer) {
    return `
      <div class="card">
        <div class="card-head">
          <div><h2>${title}</h2><p class="muted-text">${subtitle}</p></div>
          <button class="primary-btn small" data-action="${addHandlerName}">${addLabel}</button>
        </div>
        ${items.length === 0 ? '<p class="muted-text">Nothing added yet.</p>' : items.map(rowRenderer).join('')}
      </div>
    `;
  }

  function renderSettingsAndThemeStudio() {
    const t = state.theme;
    const sc = t.scene || 'koi';
    const selId = pond && pond.selectedFishId;
    const selHabit = selId ? state.habits.find((h) => h.id === selId) : null;
    const sceneColorMeta = {
      koi: { k1: 'pondWater', l1: 'Pond Water', k2: 'koiColor', l2: 'Koi Colour', d1: '#4E7D73', d2: '#E86A3C' },
      moon: { k1: 'moonSky', l1: 'Night Sky', k2: 'moonColor', l2: 'Moon Glow', d1: '#0B1636', d2: '#F4F6FC' },
      firefly: { k1: 'forestBg', l1: 'Forest Shade', k2: 'fireflyColor', l2: 'Firefly Glow', d1: '#092216', d2: '#FFE46E' },
      balloon: { k1: 'balloonSky', l1: 'Sky Tint', k2: 'balloonTint', l2: 'Balloon Accent', d1: '#4FA9DC', d2: '#FF7B72' }
    }[sc];
    const objLabel = selHabit ? `Selected: ${selHabit.name}` : sceneColorMeta.l2;
    const objColorVal = (selHabit && selHabit.color) ? selHabit.color : (t[sceneColorMeta.k2] || sceneColorMeta.d2);

    return `
      <div class="card">
        <h2>🎨 Theme Studio</h2>
        <p class="muted-text" style="margin-bottom:10px">Choose your living habit scene &amp; palette.</p>
        <div class="segmented" style="margin-bottom:12px">
          ${[
            ['koi', '🐟 Koi Pond'],
            ['moon', '🌙 Moon Garden'],
            ['firefly', '✨ Firefly Forest'],
            ['balloon', '🎈 Balloon Sky']
          ].map(([sid, slbl]) => `
            <button type="button" class="seg-btn${sc === sid ? ' active' : ''}" data-scene="${sid}">${slbl}</button>
          `).join('')}
        </div>
        <div class="theme-grid">
          ${Object.entries(THEME_PRESETS).map(([id, p]) => `
            <button type="button" class="theme-chip${t.preset === id ? ' active' : ''}" data-preset="${id}">
              <div class="theme-swatch-row">
                <span class="swatch-dot" style="background:${p.bg}"></span>
                <span class="swatch-dot" style="background:${p.primary}"></span>
                <span class="swatch-dot" style="background:${p.accent}"></span>
              </div>
              <span>${p.name}</span>
            </button>
          `).join('')}
        </div>

        <div class="grid-2" style="margin-top:12px">
          <label class="list-row" style="margin:0;cursor:pointer">
            <span style="font-size:13px;font-weight:700">${sceneColorMeta.l1}</span>
            <input id="inp-scene-c1" data-color-key="${sceneColorMeta.k1}" type="color" value="${t[sceneColorMeta.k1] || sceneColorMeta.d1}">
          </label>
          <label class="list-row" style="margin:0;cursor:pointer">
            <span style="font-size:13px;font-weight:700">${esc(objLabel)}</span>
            <input id="inp-scene-c2" data-color-key="${sceneColorMeta.k2}" type="color" value="${objColorVal}">
          </label>
        </div>

        <div class="grid-2" style="margin-top:10px">
          <button type="button" class="secondary-btn" id="btn-toggle-dark">${t.darkMode ? '☀️ Light Mode' : '🌙 Dark Mode'}</button>
          ${sc === 'koi'
            ? `<button type="button" class="secondary-btn" id="btn-toggle-rain">${t.rain ? '🌦️ Rain: On' : '🌧️ Rain: Off'}</button>`
            : `<div class="list-row" style="margin:0;justify-content:center;font-size:12px;font-weight:700">${
                sc === 'moon' ? '✨ Tap sky for asteroid' : sc === 'firefly' ? '✨ Tap forest to gather' : '🎆 Tap sky for crackers'
              }</div>`
          }
        </div>
        ${sc === 'koi' ? `
          <div style="margin-top:10px">
            <button type="button" class="secondary-btn" style="width:100%" id="btn-cycle-daynight">
              Pond Time: ${t.dayNight === 'night' ? '🌙 Night' : t.dayNight === 'auto' ? '🕒 Auto' : '☀️ Day'}
            </button>
          </div>
        ` : ''}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>☁️ Google Sheets Sync</h2>
            <p class="muted-text">Keep each person's data in a separate Google Sheet or tab</p>
          </div>
          <button type="button" class="secondary-btn small" id="btn-gs-guide">Setup Guide</button>
        </div>
        ${(() => {
          const cfg = loadSyncCfg();
          return `
            <form class="form-stack" id="f-gs-sync">
              <label style="font-size:12px;color:var(--muted)">Web App URL (Apps Script)</label>
              <input class="text-input" id="gs-url" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(cfg.url)}">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <div>
                  <label style="font-size:12px;color:var(--muted)">Profile / Tab Name</label>
                  <input class="text-input" id="gs-profile" placeholder="planner_data" value="${esc(cfg.profile)}">
                </div>
                <div>
                  <label style="font-size:12px;color:var(--muted)">Passphrase (optional)</label>
                  <input class="text-input" id="gs-token" type="password" placeholder="Optional secret" value="${esc(cfg.token)}">
                </div>
              </div>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
                <input type="checkbox" id="gs-auto"${cfg.autoSync ? ' checked' : ''}>
                Auto-sync changes to Google Sheets
              </label>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="submit" class="primary-btn small">Save Sync Settings</button>
                <button type="button" class="secondary-btn small" id="btn-gs-push">Push to Sheet</button>
                <button type="button" class="secondary-btn small" id="btn-gs-pull">Pull from Sheet</button>
              </div>
              <p class="muted-text" style="font-size:11px;margin:0">
                ${cfg.lastSync ? `Last synced: ${esc(cfg.lastSync)} · ` : ''}Photos remain stored privately on this device.
              </p>
            </form>
          `;
        })()}
      </div>

      <div class="card">
        <h2>💾 Backup &amp; Restore</h2>
        <p class="muted-text" style="margin-bottom:10px">All data is stored locally in your browser.</p>
        <div class="grid-2">
          <button type="button" class="secondary-btn" id="btn-export-json">Export JSON</button>
          <label class="secondary-btn" style="text-align:center;cursor:pointer">
            Import JSON
            <input id="inp-import-json" type="file" accept=".json,application/json" hidden>
          </label>
        </div>
        <button type="button" class="danger-btn" style="width:100%;margin-top:10px" id="btn-clear-all-data">Clear All Data (Start Fresh)</button>
        <button type="button" class="secondary-btn" style="width:100%;margin-top:8px" id="btn-reset-data">Reset to Sample 2027 Data</button>
      </div>
    `;
  }

  function computeHabitFishData() {
    const allKeys = Object.keys(state.days).sort();
    const maxKey = allKeys.length && allKeys[allKeys.length - 1] > selectedKey
      ? allKeys[allKeys.length - 1]
      : selectedKey;

    return state.habits.map((h) => {
      let totalFed = 0;
      let missedRun = 0;
      let reviveRun = 0;
      let dead = false;
      let started = false;

      // Walk logged days chronologically up to maxKey
      allKeys.forEach((k) => {
        if (k > maxKey) return;
        const done = (state.days[k].completed || []).includes(h.id);
        if (done) {
          started = true;
          totalFed += 1;
          missedRun = 0;
          if (dead) {
            reviveRun += 1;
            if (reviveRun >= 3) {
              dead = false;
              reviveRun = 0;
            }
          }
        } else if (started) {
          missedRun += 1;
          reviveRun = 0;
          if (missedRun >= 5) {
            dead = true;
          }
        }
      });

      const fedToday = getDay(selectedKey).completed.includes(h.id);
      return {
        id: h.id,
        name: h.name,
        emoji: h.emoji || '🌿',
        color: h.color || '',
        totalFed,
        fedToday,
        dead,
        reviveRun
      };
    });
  }

  function syncPondHabits() {
    if (!pond) return;
    pond.setHabits(computeHabitFishData());
  }

  function render() {
    syncPondHabits();
    renderHeader();
    let html = '';
    switch (activeView) {
      case 'overview': html = renderOverview(); break;
      case 'planner': html = renderPlanner(); break;
      case 'habits': html = renderHabits(); break;
      case 'goals': html = renderGoals(); break;
      case 'fitness': html = renderFitness(); break;
      case 'finance': html = renderFinance(); break;
      case 'calendar': html = renderCalendar(); break;
      case 'year-in-pixels': html = renderYearInPixels(); break;
      case 'achievements': html = renderAchievements(); break;
      case 'settings': html = renderSettingsAndThemeStudio(); break;

      case 'career': html = renderCareer(); break;
      case 'reading': html = renderReading(); break;
      case 'mood': html = renderMoodEnergy(); break;
      case 'journal': html = renderJournal(); break;
      case 'one-percent': html = renderOnePercent(); break;
      case 'weekly-reflection': html = renderWeeklyReflection(); break;
      case 'memories': html = renderMemories(); break;
      case 'dream-board': html = renderDreamBoard(); break;
      case 'countdowns':
        html = renderSimpleListSection('Countdowns', 'Days until 2027 milestones', state.countdowns, '+ Add Countdown', 'add-countdown', (c) => {
          const daysLeft = Math.ceil((parseKey(c.date) - parseKey(selectedKey)) / 86400000);
          return `<div class="list-row interactive-tile" data-collection="countdowns" data-item-id="${c.id}"><button class="tile-delete-x" type="button" aria-label="Delete">✕</button><div><strong>${esc(c.title)}</strong><div class="muted-text">${esc(c.date)}</div></div><strong>${daysLeft >= 0 ? `${daysLeft}d left` : 'Passed'}</strong></div>`;
        });
        break;
      case 'time-capsule':
        html = renderSimpleListSection('Time Capsule', 'Letters to your future self', state.timeCapsules, '+ Write Letter', 'add-capsule', (tc) => `
          <div class="list-row interactive-tile" data-collection="timeCapsules" data-item-id="${tc.id}" style="flex-direction:column;align-items:flex-start">
            <button class="tile-delete-x" type="button" aria-label="Delete">✕</button>
            <strong>💌 ${esc(tc.title)} (Unlocks ${esc(tc.unlockDate)})</strong>
            <div class="muted-text">${esc(tc.message)}</div>
          </div>
        `);
        break;
      case 'life-timeline':
        html = renderSimpleListSection('Life Timeline', '2027 chapters & milestones', state.timeline, '+ Add Milestone', 'add-timeline', (t) => `
          <div class="list-row interactive-tile" data-collection="timeline" data-item-id="${t.id}" style="flex-direction:column;align-items:flex-start">
            <button class="tile-delete-x" type="button" aria-label="Delete">✕</button>
            <strong>${esc(t.date)} · ${esc(t.title)}</strong><div class="muted-text">${esc(t.detail)}</div>
          </div>
        `);
        break;
      case 'reports':
        html = `
          <div class="card">
            <h2>2027 Summary Report</h2>
            <div class="list-row"><span>Current Streak</span><strong>${state.streak.current} days</strong></div>
            <div class="list-row"><span>Goals Tracked</span><strong>${state.goals.length}</strong></div>
            <div class="list-row"><span>Workouts Logged</span><strong>${state.fitness.workoutsCount}</strong></div>
            <div class="list-row"><span>Books Completed</span><strong>${state.books.filter((b) => b.status === 'Completed').length}</strong></div>
            <div class="list-row"><span>This Month Spend</span><strong>${formatINR(state.finance.spentThisMonth)}</strong></div>
          </div>
        `;
        break;
      default:
        html = renderOverview();
    }

    const editBar = editMode ? `
      <div class="edit-mode-bar">
        <span>Drag tiles to reorder or tap ✕ to delete</span>
        <button type="button" class="primary-btn small" id="btn-done-edit">Done</button>
      </div>
    ` : '';

    el.viewRoot.classList.toggle('edit-mode', editMode);
    el.viewRoot.innerHTML = editBar + html;
    bindViewEvents();
  }

  function bindViewEvents() {
    const doneEditBtn = document.getElementById('btn-done-edit');
    if (doneEditBtn) {
      doneEditBtn.addEventListener('click', () => {
        editMode = false;
        render();
      });
    }

    initTileInteractions();

    el.viewRoot.querySelectorAll('[data-go]').forEach((b) => {
      b.addEventListener('click', () => navigate(b.dataset.go));
    });

    el.viewRoot.querySelectorAll('[data-toggle-habit]').forEach((b) => {
      b.addEventListener('click', () => {
        if (editMode || suppressNextClick) return;
        const id = b.dataset.toggleHabit;
        const rec = ensureDay(selectedKey);
        const i = rec.completed.indexOf(id);
        const completedNow = i === -1;
        if (completedNow) rec.completed.push(id); else rec.completed.splice(i, 1);
        persist();
        syncPondHabits();
        if (completedNow && pond) {
          pond.feedFish(id);
        }
        render();
      });
    });

    const restBtn = document.getElementById('ov-use-rest');
    if (restBtn) {
      restBtn.addEventListener('click', () => {
        if (state.streak.restPasses <= 0) return showToast('No rest passes left');
        state.streak.restPasses -= 1;
        persist();
        render();
        showToast('Rest pass applied — streak protected!');
      });
    }

    // Planner inputs
    const oneLine = document.getElementById('inp-one-line');
    const dayNotes = document.getElementById('inp-day-notes');
    if (oneLine) {
      oneLine.addEventListener('input', () => { ensureDay(selectedKey).oneLine = oneLine.value; persist(); });
    }
    if (dayNotes) {
      dayNotes.addEventListener('input', () => { ensureDay(selectedKey).notes = dayNotes.value; persist(); });
    }
    el.viewRoot.querySelectorAll('[data-set-mood]').forEach((b) => {
      b.addEventListener('click', () => {
        const rec = ensureDay(selectedKey);
        rec.mood = rec.mood === b.dataset.setMood ? '' : b.dataset.setMood;
        persist();
        render();
      });
    });

    // Goal progress modal with interactive circular dial + Category/Unit dropdowns
    el.viewRoot.querySelectorAll('[data-goal-id]').forEach((card) => {
      card.addEventListener('click', () => {
        if (editMode || suppressNextClick) return;
        const g = state.goals.find((x) => x.id === card.dataset.goalId);
        if (!g) return;
        openModal('Update Goal', renderGoalModalBody(g), (box) => {
          mountGoalDial(box, g.progress, (vals) => {
            g.progress = vals.progress;
            g.achieved = vals.achieved;
            g.title = vals.title || g.title;
            g.category = vals.category;
            g.targetLabel = vals.targetLabel;
            persist(); closeModal(); render(); showToast('Goal updated');
          });
        });
      });
    });

    // Add Habit / Goal / Fitness / Finance / Simple Modals
    const addHabitBtn = document.getElementById('btn-add-habit');
    if (addHabitBtn) {
      addHabitBtn.addEventListener('click', () => {
        openModal('New Habit', `
          <form class="form-stack" id="f-add-habit">
            <input class="text-input" id="h-name" placeholder="Habit name" required>
            <input class="text-input" id="h-emoji" placeholder="Emoji (e.g. 🌿)" value="🌿">
            <select class="text-input" id="h-group">
              <option value="morning">Morning</option><option value="anytime">Anytime</option><option value="evening">Evening</option>
            </select>
            <button class="primary-btn" type="submit">Add Habit</button>
          </form>
        `, (box) => {
          box.querySelector('#f-add-habit').addEventListener('submit', (e) => {
            e.preventDefault();
            state.habits.push({
              id: `h-${Date.now().toString(36)}`,
              name: box.querySelector('#h-name').value.trim(),
              emoji: box.querySelector('#h-emoji').value.trim() || '🌿',
              group: box.querySelector('#h-group').value,
              cue: '', weeklyTarget: 7, weeklyDone: 0
            });
            persist(); closeModal(); render(); showToast('Habit added');
          });
        });
      });
    }

    const addGoalBtn = document.getElementById('btn-add-goal');
    if (addGoalBtn) {
      addGoalBtn.addEventListener('click', () => {
        const blank = { title: '', category: 'Personal', progress: 10, targetLabel: '30 days' };
        openModal('New 2027 Goal', renderGoalModalBody(blank), (box) => {
          mountGoalDial(box, blank.progress, (vals) => {
            if (!vals.title) return;
            state.goals.push({
              id: `g-${Date.now().toString(36)}`,
              title: vals.title,
              category: vals.category,
              progress: vals.progress,
              achieved: vals.achieved,
              targetLabel: vals.targetLabel
            });
            persist(); closeModal(); render(); showToast('Goal added');
          });
        });
      });
    }

    const editPrs = document.getElementById('btn-edit-prs');
    if (editPrs) {
      editPrs.addEventListener('click', () => {
        const f = ensureFitnessData();
        const p = f.prs;
        openModal('Update Strength PRs (kg)', `
          <form class="form-stack" id="f-prs">
            <label>Bench (kg)</label><input class="text-input" id="pr-b" type="number" step="0.5" min="0" value="${p.bench}">
            <label>Squat (kg)</label><input class="text-input" id="pr-s" type="number" step="0.5" min="0" value="${p.squat}">
            <label>Deadlift (kg)</label><input class="text-input" id="pr-d" type="number" step="0.5" min="0" value="${p.deadlift}">
            <button class="primary-btn" type="submit">Save PRs</button>
          </form>
        `, (box) => {
          box.querySelector('#f-prs').addEventListener('submit', (e) => {
            e.preventDefault();
            const next = {
              bench: Number(box.querySelector('#pr-b').value) || 0,
              squat: Number(box.querySelector('#pr-s').value) || 0,
              deadlift: Number(box.querySelector('#pr-d').value) || 0
            };
            let anyNew = false;
            ['bench', 'squat', 'deadlift'].forEach((k) => {
              const oldVal = Number(p[k]) || 0;
              if (next[k] > oldVal) {
                if (oldVal > 0) f.prevPrs[k] = oldVal;
                f.prNew[k] = true;
                anyNew = true;
              } else if (next[k] < oldVal) {
                f.prNew[k] = false;
              }
              p[k] = next[k];
            });
            persist(); closeModal(); render();
            showToast(anyNew ? 'New Strength PR saved!' : 'Strength PRs updated');
          });
        });
      });
    }

    const editBw = document.getElementById('btn-edit-bw');
    if (editBw) {
      editBw.addEventListener('click', () => {
        const f = ensureFitnessData();
        const bw = f.bodyweight;
        const curMin = Math.floor((Number(bw.plankSec) || 0) / 60);
        const curSec = (Number(bw.plankSec) || 0) % 60;
        openModal('Update Bodyweight Records', `
          <form class="form-stack" id="f-bw">
            <label>Push-ups (max consecutive reps)</label>
            <input class="text-input" id="bw-push" type="number" step="1" min="0" value="${bw.pushups || 0}">
            <label>Pull-ups (max consecutive reps)</label>
            <input class="text-input" id="bw-pull" type="number" step="1" min="0" value="${bw.pullups || 0}">
            <label>Plank (longest hold)</label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <div><span class="muted-text" style="font-size:11px;display:block;margin-bottom:3px">Minutes</span><input class="text-input" id="bw-pmin" type="number" step="1" min="0" placeholder="0" value="${curMin}"></div>
              <div><span class="muted-text" style="font-size:11px;display:block;margin-bottom:3px">Seconds</span><input class="text-input" id="bw-psec" type="number" step="1" min="0" max="59" placeholder="0" value="${curSec}"></div>
            </div>
            <button class="primary-btn" type="submit">Save Records</button>
          </form>
        `, (box) => {
          box.querySelector('#f-bw').addEventListener('submit', (e) => {
            e.preventDefault();
            const nextPush = Math.max(0, Math.round(Number(box.querySelector('#bw-push').value) || 0));
            const nextPull = Math.max(0, Math.round(Number(box.querySelector('#bw-pull').value) || 0));
            const pMin = Math.max(0, Math.round(Number(box.querySelector('#bw-pmin').value) || 0));
            const pSec = Math.max(0, Math.min(59, Math.round(Number(box.querySelector('#bw-psec').value) || 0)));
            const nextPlank = pMin * 60 + pSec;

            const updates = { pushups: nextPush, pullups: nextPull, plankSec: nextPlank };
            let anyNew = false;
            ['pushups', 'pullups', 'plankSec'].forEach((k) => {
              const oldVal = Number(bw[k]) || 0;
              if (updates[k] > oldVal) {
                if (oldVal > 0) bw.prev[k] = oldVal;
                bw.prNew[k] = true;
                anyNew = true;
              } else if (updates[k] < oldVal) {
                bw.prNew[k] = false;
              }
              bw[k] = updates[k];
            });
            persist(); closeModal(); render();
            showToast(anyNew ? 'New Bodyweight PR saved!' : 'Bodyweight records updated');
          });
        });
      });
    }

    const logWeight = document.getElementById('btn-log-weight');
    if (logWeight) {
      logWeight.addEventListener('click', () => {
        openModal('Log Body Weight', `
          <form class="form-stack" id="f-wt">
            <label>Date</label>
            <input class="text-input" id="wt-date" type="date" value="${selectedKey}" required>
            <label>Weight (kg)</label>
            <input class="text-input" id="wt-kg" type="number" step="0.1" min="20" max="300" placeholder="e.g. 64.5" required>
            <button class="primary-btn" type="submit">Save Weight</button>
          </form>
        `, (box) => {
          box.querySelector('#f-wt').addEventListener('submit', (e) => {
            e.preventDefault();
            const f = ensureFitnessData();
            const dt = box.querySelector('#wt-date').value || selectedKey;
            const kg = Number(box.querySelector('#wt-kg').value);
            f.weights.push({ date: dt, kg });
            f.weights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
            selectedWeightIdx = f.weights.findIndex((w) => w.date === dt && w.kg === kg);
            persist(); closeModal(); render(); showToast('Weight logged');
          });
        });
      });
    }

    // Weight chart point interaction & tooltip
    const wtTooltip = document.getElementById('weight-chart-tooltip');
    document.querySelectorAll('[data-weight-idx]').forEach((ptEl) => {
      const idx = Number(ptEl.getAttribute('data-weight-idx'));
      const f = ensureFitnessData();
      const sorted = [...f.weights].sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const pt = sorted[idx];
      if (!pt) return;

      ptEl.addEventListener('mouseenter', () => {
        if (!wtTooltip) return;
        wtTooltip.textContent = `${formatFitnessDate(pt.date)} · ${pt.kg} kg`;
        wtTooltip.classList.remove('hidden');
      });
      ptEl.addEventListener('mouseleave', () => {
        if (wtTooltip) wtTooltip.classList.add('hidden');
      });
      ptEl.addEventListener('click', () => {
        selectedWeightIdx = selectedWeightIdx === idx ? -1 : idx;
        render();
      });
    });

    const toggleWtList = document.getElementById('btn-toggle-weight-list');
    if (toggleWtList) {
      toggleWtList.addEventListener('click', () => {
        showWeightHistory = !showWeightHistory;
        render();
      });
    }

    document.querySelectorAll('[data-weight-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = ensureFitnessData();
        f.weights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const idx = Number(btn.getAttribute('data-weight-edit'));
        const entry = f.weights[idx];
        if (!entry) return;
        openModal('Edit Weight Entry', `
          <form class="form-stack" id="f-wt-edit">
            <label>Date</label>
            <input class="text-input" id="wte-date" type="date" value="${esc(entry.date)}" required>
            <label>Weight (kg)</label>
            <input class="text-input" id="wte-kg" type="number" step="0.1" min="20" max="300" value="${entry.kg}" required>
            <button class="primary-btn" type="submit">Update Entry</button>
          </form>
        `, (box) => {
          box.querySelector('#f-wt-edit').addEventListener('submit', (e) => {
            e.preventDefault();
            entry.date = box.querySelector('#wte-date').value || entry.date;
            entry.kg = Number(box.querySelector('#wte-kg').value);
            f.weights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
            selectedWeightIdx = f.weights.indexOf(entry);
            persist(); closeModal(); render(); showToast('Weight entry updated');
          });
        });
      });
    });

    document.querySelectorAll('[data-weight-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = ensureFitnessData();
        f.weights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const idx = Number(btn.getAttribute('data-weight-del'));
        const [removed] = f.weights.splice(idx, 1);
        if (!removed) return;
        selectedWeightIdx = -1;
        persist(); render();
        showToast('Weight entry deleted', () => {
          f.weights.push(removed);
          f.weights.sort((a, b) => String(a.date).localeCompare(String(b.date)));
          persist(); render(); showToast('Weight entry restored');
        });
      });
    });

    const toggleCompare = document.getElementById('btn-toggle-photo-compare');
    if (toggleCompare) {
      toggleCompare.addEventListener('click', () => {
        photoCompareMode = !photoCompareMode;
        photoCompareIds = [];
        render();
      });
    }

    document.querySelectorAll('[data-photo-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const f = ensureFitnessData();
        const id = btn.getAttribute('data-photo-del');
        const idx = f.photos.findIndex((p) => p.id === id);
        if (idx === -1) return;
        const [removed] = f.photos.splice(idx, 1);
        persist(); render();
        showToast('Photo deleted', () => {
          f.photos.splice(idx, 0, removed);
          persist(); render(); showToast('Photo restored');
        });
      });
    });

    document.querySelectorAll('[data-photo-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const f = ensureFitnessData();
        const id = card.getAttribute('data-photo-id');
        const photo = f.photos.find((p) => p.id === id);
        if (!photo) return;

        if (photoCompareMode) {
          const existing = photoCompareIds.indexOf(id);
          if (existing !== -1) {
            photoCompareIds.splice(existing, 1);
            render();
            return;
          }
          photoCompareIds.push(id);
          if (photoCompareIds.length === 2) {
            const p1 = f.photos.find((p) => p.id === photoCompareIds[0]);
            const p2 = f.photos.find((p) => p.id === photoCompareIds[1]);
            photoCompareMode = false;
            photoCompareIds = [];
            render();
            if (p1 && p2) {
              const ordered = [p1, p2].sort((a, b) => String(a.date).localeCompare(String(b.date)));
              const d1 = parseKey(ordered[0].date);
              const d2 = parseKey(ordered[1].date);
              const daysDiff = Math.round(Math.abs(d2 - d1) / 86400000);
              openModal(`Compare Photos (${daysDiff} days apart)`, `
                <div class="compare-grid">
                  <div class="compare-pane">
                    <img src="${ordered[0].dataUrl}" alt="${esc(ordered[0].label)}">
                    <div class="photo-meta"><strong>${esc(formatFitnessDate(ordered[0].date))}</strong> · ${esc(ordered[0].label)}</div>
                  </div>
                  <div class="compare-pane">
                    <img src="${ordered[1].dataUrl}" alt="${esc(ordered[1].label)}">
                    <div class="photo-meta"><strong>${esc(formatFitnessDate(ordered[1].date))}</strong> · ${esc(ordered[1].label)}</div>
                  </div>
                </div>
              `);
            }
            return;
          }
          render();
          return;
        }

        openModal(`${formatFitnessDate(photo.date)} · ${photo.label}`, `
          <div class="form-stack">
            <img class="photo-modal-img" src="${photo.dataUrl}" alt="${esc(photo.label)}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="muted-text">${esc(formatFitnessDate(photo.date))}</span>
              <button class="secondary-btn small" id="btn-modal-del-photo">Delete Photo</button>
            </div>
          </div>
        `, (box) => {
          box.querySelector('#btn-modal-del-photo').addEventListener('click', () => {
            const idx = f.photos.findIndex((p) => p.id === photo.id);
            if (idx === -1) return;
            const [removed] = f.photos.splice(idx, 1);
            persist(); closeModal(); render();
            showToast('Photo deleted', () => {
              f.photos.splice(idx, 0, removed);
              persist(); render(); showToast('Photo restored');
            });
          });
        });
      });
    });

    const photoInput = document.getElementById('inp-fitness-photo');
    if (photoInput) {
      photoInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          ensureFitnessData().photos.push({ id: `ph-${Date.now()}`, date: selectedKey, label: 'Progress', dataUrl: String(reader.result) });
          persist(); render(); showToast('Photo saved privately');
        };
        reader.readAsDataURL(file);
      });
    }

    function openFinanceEntryModal(existingTx = null) {
      const isEdit = Boolean(existingTx);
      const initType = existingTx ? (existingTx.type === 'income' ? 'income' : 'expense') : 'expense';
      const initCat = existingTx ? normalizeFinanceCategory(existingTx.category, initType) : EXPENSE_CATEGORIES[0];
      const initDate = existingTx ? existingTx.date : `${financeMonth}-15`;

      const buildCategoryOptions = (type, selectedCat) => {
        const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
        return list.map((c) => `<option value="${esc(c)}"${c === selectedCat ? ' selected' : ''}>${esc(c)}</option>`).join('');
      };

      openModal(isEdit ? 'Edit Finance Entry' : 'Add Finance Entry', `
        <form class="form-stack" id="f-tx">
          <label>Description</label>
          <input class="text-input" id="tx-title" placeholder="e.g. Groceries, Monthly Salary" value="${existingTx ? esc(existingTx.title) : ''}" required>
          <label>Amount (₹)</label>
          <input class="text-input" id="tx-amt" type="number" step="1" min="1" placeholder="Amount (₹)" value="${existingTx ? existingTx.amount : ''}" required>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Type</label>
              <select class="text-input" id="tx-type">
                <option value="expense"${initType === 'expense' ? ' selected' : ''}>Expense</option>
                <option value="income"${initType === 'income' ? ' selected' : ''}>Income</option>
              </select>
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Category</label>
              <select class="text-input" id="tx-cat">${buildCategoryOptions(initType, initCat)}</select>
            </div>
          </div>
          <label>Date</label>
          <input class="text-input" id="tx-date" type="date" value="${esc(initDate)}" required>
          <button class="primary-btn" type="submit">${isEdit ? 'Update Entry' : 'Save'}</button>
        </form>
      `, (box) => {
        const typeSel = box.querySelector('#tx-type');
        const catSel = box.querySelector('#tx-cat');
        typeSel.addEventListener('change', () => {
          const nextType = typeSel.value;
          const defCat = nextType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0];
          catSel.innerHTML = buildCategoryOptions(nextType, defCat);
        });

        box.querySelector('#f-tx').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#tx-title').value.trim();
          const amt = Number(box.querySelector('#tx-amt').value);
          const type = typeSel.value === 'income' ? 'income' : 'expense';
          const category = catSel.value;
          const date = box.querySelector('#tx-date').value || selectedKey;
          if (!title || !(amt > 0)) {
            showToast('Enter a valid description and amount');
            return;
          }

          if (isEdit) {
            existingTx.title = title;
            existingTx.amount = amt;
            existingTx.type = type;
            existingTx.category = category;
            existingTx.date = date;
          } else {
            state.finance.transactions.unshift({
              id: `tx-${Date.now()}`,
              date,
              title,
              category,
              amount: amt,
              type
            });
          }
          if (/^\d{4}-\d{2}/.test(date)) financeMonth = date.slice(0, 7);
          syncFinanceDerived();
          persist(); closeModal(); render();
          showToast(isEdit ? 'Transaction updated' : 'Transaction saved');
        });
      });
    }

    const selFinMonth = document.getElementById('sel-finance-month');
    if (selFinMonth) {
      selFinMonth.addEventListener('change', () => {
        financeMonth = selFinMonth.value;
        financeIeIdx = -1;
        financeSavIdx = -1;
        syncFinanceDerived();
        render();
      });
    }

    const editBudgetBtn = document.getElementById('btn-edit-budget');
    if (editBudgetBtn) {
      editBudgetBtn.addEventListener('click', () => {
        openModal('Monthly Budget Settings', `
          <form class="form-stack" id="f-budget">
            <label>Monthly Spending Budget (₹)</label>
            <input class="text-input" id="fin-budget-inp" type="number" step="500" min="0" value="${Number(state.finance.monthlyBudget) || 0}" required>
            <p class="muted-text" style="font-size:12px">Updating your budget does not alter historical transactions.</p>
            <button class="primary-btn" type="submit">Save Budget</button>
          </form>
        `, (box) => {
          box.querySelector('#f-budget').addEventListener('submit', (e) => {
            e.preventDefault();
            const val = Math.max(0, Number(box.querySelector('#fin-budget-inp').value) || 0);
            state.finance.monthlyBudget = val;
            persist(); closeModal(); render(); showToast('Monthly budget updated');
          });
        });
      });
    }

    const addTx = document.getElementById('btn-add-tx');
    if (addTx) addTx.addEventListener('click', () => openFinanceEntryModal(null));

    el.viewRoot.querySelectorAll('[data-tx-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-tx-edit');
        const tx = state.finance.transactions.find((t) => t.id === id);
        if (tx) openFinanceEntryModal(tx);
      });
    });

    el.viewRoot.querySelectorAll('[data-tx-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-tx-del');
        const idx = state.finance.transactions.findIndex((t) => t.id === id);
        if (idx === -1) return;
        const [removed] = state.finance.transactions.splice(idx, 1);
        syncFinanceDerived();
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.finance.transactions.splice(idx, 0, removed);
          syncFinanceDerived();
          persist(); render(); showToast('Transaction restored');
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-tx-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        financeTxFilter = btn.getAttribute('data-tx-filter');
        financeTxShowAll = false;
        render();
      });
    });

    const toggleTxAll = document.getElementById('btn-toggle-tx-all');
    if (toggleTxAll) {
      toggleTxAll.addEventListener('click', () => {
        financeTxShowAll = !financeTxShowAll;
        render();
      });
    }

    el.viewRoot.querySelectorAll('[data-ie-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        financeChartRange = btn.getAttribute('data-ie-range');
        financeIeIdx = -1;
        render();
      });
    });

    const ieTooltip = document.getElementById('ie-chart-tooltip');
    el.viewRoot.querySelectorAll('[data-ie-idx]').forEach((grp) => {
      const idx = Number(grp.getAttribute('data-ie-idx'));
      const data = financeChartRange === 'yearly'
        ? [{ month: `${YEAR} Total`, income: state.finance.months.reduce((s, m) => s + m.income, 0), expenses: state.finance.months.reduce((s, m) => s + m.expenses, 0) }]
        : state.finance.months;
      const item = data[idx];
      if (!item) return;
      grp.addEventListener('mouseenter', () => {
        if (!ieTooltip) return;
        ieTooltip.textContent = `${item.month}: +${formatINR(item.income)} / -${formatINR(item.expenses)}`;
        ieTooltip.classList.remove('hidden');
      });
      grp.addEventListener('mouseleave', () => {
        if (ieTooltip) ieTooltip.classList.add('hidden');
      });
      grp.addEventListener('click', () => {
        financeIeIdx = financeIeIdx === idx ? -1 : idx;
        render();
      });
    });

    const savTooltip = document.getElementById('sav-chart-tooltip');
    el.viewRoot.querySelectorAll('[data-sav-idx]').forEach((grp) => {
      const idx = Number(grp.getAttribute('data-sav-idx'));
      const item = state.finance.months[idx];
      if (!item) return;
      const net = item.income - item.expenses;
      const savPct = item.income > 0 ? Math.round((net / item.income) * 100) : 0;
      grp.addEventListener('mouseenter', () => {
        if (!savTooltip) return;
        savTooltip.textContent = `${item.month}: ${formatINR(net)} (${savPct}%)`;
        savTooltip.classList.remove('hidden');
      });
      grp.addEventListener('mouseleave', () => {
        if (savTooltip) savTooltip.classList.add('hidden');
      });
      grp.addEventListener('click', () => {
        financeSavIdx = financeSavIdx === idx ? -1 : idx;
        render();
      });
    });

    // Pixels & Calendar
    el.viewRoot.querySelectorAll('[data-pixel-lens]').forEach((b) => {
      b.addEventListener('click', () => { pixelLens = b.dataset.pixelLens; render(); });
    });
    el.viewRoot.querySelectorAll('[data-pixel-key], [data-cal-day]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedKey = b.dataset.pixelKey || b.dataset.calDay;
        navigate('planner');
      });
    });
    const calPrev = document.getElementById('cal-prev');
    const calNext = document.getElementById('cal-next');
    if (calPrev) calPrev.addEventListener('click', () => { calendarMonth = (calendarMonth + 11) % 12; render(); });
    if (calNext) calNext.addEventListener('click', () => { calendarMonth = (calendarMonth + 1) % 12; render(); });

    // Theme Studio
    el.viewRoot.querySelectorAll('[data-scene]').forEach((b) => {
      b.addEventListener('click', () => {
        state.theme.scene = b.dataset.scene;
        persist(); applyTheme(); render();
      });
    });
    el.viewRoot.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = THEME_PRESETS[b.dataset.preset];
        state.theme.preset = b.dataset.preset;
        state.theme.pondWater = p.pondWater;
        state.theme.koiColor = p.koiColor;
        state.theme.moonSky = p.moonSky;
        state.theme.moonColor = p.moonColor;
        state.theme.forestBg = p.forestBg;
        state.theme.fireflyColor = p.fireflyColor;
        state.theme.balloonSky = p.balloonSky;
        state.theme.balloonTint = p.balloonTint;
        state.theme.darkMode = Boolean(p.isDark);
        persist(); applyTheme(); render();
      });
    });
    const c1 = document.getElementById('inp-scene-c1');
    const c2 = document.getElementById('inp-scene-c2');
    if (c1) c1.addEventListener('input', () => {
      let val = c1.value;
      if (c1.dataset.colorKey === 'forestBg') {
        const clean = val.replace('#', '');
        if (clean.length === 6) {
          const num = parseInt(clean, 16);
          const r = Math.min(20, Math.round(((num >> 16) & 0xff) * 0.08));
          const g = Math.min(24, Math.round(((num >> 8) & 0xff) * 0.095));
          const b = Math.min(22, Math.round((num & 0xff) * 0.085));
          val = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
          c1.value = val;
        }
      }
      state.theme[c1.dataset.colorKey] = val;
      persist();
      applyTheme();
    });
    if (c2) c2.addEventListener('input', () => {
      const selId = pond && pond.selectedFishId;
      const selHabit = selId ? state.habits.find((h) => h.id === selId) : null;
      if (selHabit) {
        selHabit.color = c2.value;
        persist();
        syncPondHabits();
      } else {
        state.theme[c2.dataset.colorKey] = c2.value;
        persist();
        applyTheme();
      }
    });
    const tDark = document.getElementById('btn-toggle-dark');
    const tRain = document.getElementById('btn-toggle-rain');
    const tDN = document.getElementById('btn-cycle-daynight');
    if (tDark) tDark.addEventListener('click', () => { state.theme.darkMode = !state.theme.darkMode; persist(); applyTheme(); render(); });
    if (tRain) tRain.addEventListener('click', () => { state.theme.rain = !state.theme.rain; persist(); applyTheme(); render(); });
    if (tDN) tDN.addEventListener('click', () => {
      const order = ['day', 'night', 'auto'];
      state.theme.dayNight = order[(order.indexOf(state.theme.dayNight) + 1) % 3];
      persist(); applyTheme(); render();
    });

    // Google Sheets Sync
    const gsForm = document.getElementById('f-gs-sync');
    if (gsForm) {
      gsForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const prev = loadSyncCfg();
        saveSyncCfg({
          url: document.getElementById('gs-url').value.trim(),
          profile: document.getElementById('gs-profile').value.trim() || 'planner_data',
          token: document.getElementById('gs-token').value,
          autoSync: document.getElementById('gs-auto').checked,
          lastSync: prev.lastSync || ''
        });
        showToast('Google Sheets sync settings saved');
      });
    }
    const gsPush = document.getElementById('btn-gs-push');
    if (gsPush) gsPush.addEventListener('click', () => {
      const prev = loadSyncCfg();
      saveSyncCfg({
        url: document.getElementById('gs-url').value.trim(),
        profile: document.getElementById('gs-profile').value.trim() || 'planner_data',
        token: document.getElementById('gs-token').value,
        autoSync: document.getElementById('gs-auto').checked,
        lastSync: prev.lastSync || ''
      });
      pushToGoogleSheets(false);
    });
    const gsPull = document.getElementById('btn-gs-pull');
    if (gsPull) gsPull.addEventListener('click', () => {
      const prev = loadSyncCfg();
      saveSyncCfg({
        url: document.getElementById('gs-url').value.trim(),
        profile: document.getElementById('gs-profile').value.trim() || 'planner_data',
        token: document.getElementById('gs-token').value,
        autoSync: document.getElementById('gs-auto').checked,
        lastSync: prev.lastSync || ''
      });
      pullFromGoogleSheets();
    });
    const gsGuide = document.getElementById('btn-gs-guide');
    if (gsGuide) {
      gsGuide.addEventListener('click', () => {
        openModal('Google Sheets Setup (2 min)', `
          <div class="form-stack" style="font-size:13px;line-height:1.5">
            <ol style="padding-left:18px;margin:0;display:flex;flex-direction:column;gap:6px">
              <li>Create a new Google Sheet in your Google Drive.</li>
              <li>Open <strong>Extensions → Apps Script</strong>.</li>
              <li>Paste the code from <code>google-sheets-sync.gs</code> (in your planner folder).</li>
              <li>Optional: set a secret <code>PASSPHRASE</code> inside the script.</li>
              <li>Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <em>Me</em>, Who has access: <em>Anyone</em>).</li>
              <li>Copy the Web App URL and paste it into Settings here, then click <strong>Push to Sheet</strong>.</li>
            </ol>
            <p class="muted-text" style="font-size:12px;margin:0">
              <strong>Two people:</strong> Either each person creates their own Google Sheet (most private), or both share one URL with different <strong>Profile / Tab Names</strong> (e.g. <code>person_a</code>, <code>person_b</code>).
            </p>
          </div>
        `);
      });
    }

    // Export / Import / Reset
    const exp = document.getElementById('btn-export-json');
    const imp = document.getElementById('inp-import-json');
    const rst = document.getElementById('btn-reset-data');
    if (exp) exp.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `daily-planner-2027-backup-${selectedKey}.json`;
      a.click(); URL.revokeObjectURL(url); showToast('Backup downloaded');
    });
    if (imp) imp.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          state = JSON.parse(String(r.result));
          persist(); applyTheme(); render(); showToast('Backup restored');
        } catch { showToast('Invalid JSON file'); }
      };
      r.readAsText(f);
    });
    const clrAll = document.getElementById('btn-clear-all-data');
    if (clrAll) clrAll.addEventListener('click', () => {
      if (!confirm('Clear all tasks, habits, goals, logs, finance entries, and memories to start fresh? (Your theme and Google Sheets sync settings are kept.)')) return;
      const keepTheme = state.theme ? JSON.parse(JSON.stringify(state.theme)) : createInitialState().theme;
      state = {
        version: 2,
        theme: keepTheme,
        streak: { current: 0, longest: 0, restPasses: 0 },
        habits: [],
        days: {},
        goals: [],
        fitness: {
          prs: { bench: 0, squat: 0, deadlift: 0 },
          prevPrs: {},
          prNew: {},
          bodyweight: { pushups: 0, pullups: 0, plankSec: 0, prev: {}, prNew: {} },
          targetWeight: 0,
          weights: [],
          workoutsCount: 0,
          photos: []
        },
        finance: {
          monthlyBudget: 0,
          spentThisMonth: 0,
          months: [],
          transactions: []
        },
        meetings: [],
        career: [],
        studyLogs: [],
        careerProjects: [],
        readingGoal: 12,
        books: [],
        journalEntries: [],
        memories: [],
        dreams: [],
        countdowns: [],
        timeCapsules: [],
        onePercent: [],
        reflections: [],
        timeline: []
      };
      selectedWeightIdx = -1;
      showWeightHistory = false;
      photoCompareMode = false;
      photoCompareIds = [];
      financeIeIdx = -1;
      financeSavIdx = -1;
      journalSearch = '';
      journalComposerOpen = false;
      persist(); applyTheme(); render();
      showToast('All data cleared — ready to start fresh!');
    });
    if (rst) rst.addEventListener('click', () => {
      if (!confirm('Reset all data to sample 2027 template?')) return;
      state = createInitialState();
      persist(); applyTheme(); render(); showToast('Reset complete');
    });

    // Career & Learning actions
    function openSkillModal(existing = null) {
      const isEdit = Boolean(existing);
      openModal(isEdit ? 'Edit Learning Goal' : 'Add Learning Goal', `
        <form class="form-stack" id="f-skill">
          <label>Skill Name</label>
          <input class="text-input" id="sk-title" placeholder="e.g. TypeScript, System Design" value="${existing ? esc(existing.title) : ''}" required>
          <label>Short Description</label>
          <input class="text-input" id="sk-desc" placeholder="What you want to master" value="${existing ? esc(existing.description || '') : ''}">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Category</label>
              <select class="text-input" id="sk-cat">
                ${SKILL_CATEGORIES.map((c) => `<option value="${c}"${existing && existing.category === c ? ' selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Status</label>
              <select class="text-input" id="sk-status">
                ${SKILL_STATUSES.map((st) => `<option value="${st}"${(existing ? existing.status : 'Learning') === st ? ' selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Progress (%)</label>
              <input class="text-input" id="sk-prog" type="number" min="0" max="100" value="${existing ? (existing.progress ?? 0) : 0}">
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Target Study Hours</label>
              <input class="text-input" id="sk-thours" type="number" min="0" step="1" placeholder="Optional" value="${existing && existing.targetHours ? existing.targetHours : ''}">
            </div>
          </div>
          <label>Target Completion Date</label>
          <input class="text-input" id="sk-date" type="date" value="${existing && existing.targetDate ? esc(existing.targetDate) : ''}">
          <button class="primary-btn" type="submit">${isEdit ? 'Update Skill' : 'Save Skill'}</button>
        </form>
      `, (box) => {
        box.querySelector('#f-skill').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#sk-title').value.trim();
          if (!title) return;
          const status = box.querySelector('#sk-status').value;
          const rawProg = Math.max(0, Math.min(100, Number(box.querySelector('#sk-prog').value) || 0));
          const progress = status === 'Completed' ? 100 : rawProg;
          const targetHours = Number(box.querySelector('#sk-thours').value) || 0;
          const payload = {
            title,
            description: box.querySelector('#sk-desc').value.trim(),
            category: box.querySelector('#sk-cat').value,
            status,
            progress,
            targetHours: targetHours > 0 ? targetHours : 0,
            targetDate: box.querySelector('#sk-date').value || ''
          };
          if (isEdit) {
            Object.assign(existing, payload);
          } else {
            state.career.unshift({
              id: `c-${Date.now()}`,
              hours: 0,
              resources: [],
              ...payload
            });
          }
          persist(); closeModal(); render();
          showToast(isEdit ? 'Skill updated' : 'Skill added');
        });
      });
    }

    function openStudyLogModal(prefillMinutes = 0) {
      ensureCareerData();
      if (state.career.length === 0) {
        showToast('Add a learning goal first');
        return;
      }
      const defH = Math.floor(prefillMinutes / 60);
      const defM = prefillMinutes % 60 || (prefillMinutes === 0 ? 30 : 0);
      openModal('Log Study Session', `
        <form class="form-stack" id="f-study">
          <label>Learning Goal</label>
          <select class="text-input" id="st-skill">
            ${state.career.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')}
          </select>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Hours</label>
              <input class="text-input" id="st-hrs" type="number" min="0" max="24" value="${defH}">
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Minutes</label>
              <input class="text-input" id="st-mins" type="number" min="0" max="59" value="${defM}">
            </div>
          </div>
          <label>Date</label>
          <input class="text-input" id="st-date" type="date" value="${selectedKey}" required>
          <label>Study Note (optional)</label>
          <input class="text-input" id="st-note" placeholder="What did you practice or learn?">
          <button class="primary-btn" type="submit">Save Study Log</button>
        </form>
      `, (box) => {
        box.querySelector('#f-study').addEventListener('submit', (e) => {
          e.preventDefault();
          const skillId = box.querySelector('#st-skill').value;
          const hrs = Math.max(0, Number(box.querySelector('#st-hrs').value) || 0);
          const mins = Math.max(0, Math.min(59, Number(box.querySelector('#st-mins').value) || 0));
          const totalMins = Math.round(hrs * 60 + mins);
          if (totalMins <= 0) {
            showToast('Enter at least 1 minute of study');
            return;
          }
          const date = box.querySelector('#st-date').value || selectedKey;
          const note = box.querySelector('#st-note').value.trim();

          state.studyLogs.unshift({
            id: `sl-${Date.now()}`,
            skillId,
            date,
            minutes: totalMins,
            note
          });
          const sk = state.career.find((s) => s.id === skillId);
          if (sk) {
            sk.hours = Math.round(((Number(sk.hours) || 0) + totalMins / 60) * 10) / 10;
            if (sk.targetHours > 0 && sk.status !== 'Completed') {
              sk.progress = Math.min(100, Math.round((sk.hours / sk.targetHours) * 100));
            }
          }
          persist(); closeModal(); render();
          showToast('Study session logged');
        });
      });
    }

    function openSkillResourcesModal(skill) {
      if (!Array.isArray(skill.resources)) skill.resources = [];
      const renderResBody = () => `
        <div class="form-stack">
          <div class="muted-text">${esc(skill.description || skill.category || '')} · ${skill.hours}h studied</div>
          ${skill.resources.length === 0
            ? '<p class="muted-text">No resources saved for this skill yet.</p>'
            : skill.resources.map((r) => `
              <div class="list-row" style="margin-bottom:0">
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;font-size:13px">${esc(r.title)}</div>
                  <div class="muted-text">${esc(r.type)}${r.url ? ` · <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ''}</div>
                </div>
                <button class="secondary-btn small" type="button" data-res-del="${esc(r.id)}">✕</button>
              </div>
            `).join('')
          }
          <hr style="border:none;border-top:1px solid var(--border);margin:4px 0">
          <form class="form-stack" id="f-res">
            <strong style="font-size:13px">Add Learning Resource</strong>
            <input class="text-input" id="res-title" placeholder="Resource title" required>
            <select class="text-input" id="res-type">
              ${RESOURCE_TYPES.map((rt) => `<option value="${rt}">${rt}</option>`).join('')}
            </select>
            <input class="text-input" id="res-url" type="url" placeholder="https://... (optional)">
            <button class="primary-btn small" type="submit">+ Add Resource</button>
          </form>
        </div>
      `;

      const mountRes = (box) => {
        box.querySelectorAll('[data-res-del]').forEach((b) => {
          b.addEventListener('click', () => {
            const rid = b.getAttribute('data-res-del');
            skill.resources = skill.resources.filter((r) => r.id !== rid);
            persist();
            openSkillResourcesModal(skill);
            render();
            showToast('Resource removed');
          });
        });
        box.querySelector('#f-res').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#res-title').value.trim();
          if (!title) return;
          skill.resources.unshift({
            id: `res-${Date.now()}`,
            title,
            type: box.querySelector('#res-type').value,
            url: box.querySelector('#res-url').value.trim()
          });
          persist();
          openSkillResourcesModal(skill);
          render();
          showToast('Resource saved');
        });
      };

      openModal(`${skill.title} · Resources`, renderResBody(), mountRes);
    }

    function openProjectModal(existing = null) {
      ensureCareerData();
      const isEdit = Boolean(existing);
      openModal(isEdit ? 'Edit Project' : 'Add Project', `
        <form class="form-stack" id="f-proj">
          <label>Project Name</label>
          <input class="text-input" id="pj-title" placeholder="e.g. Portfolio Site" value="${existing ? esc(existing.title) : ''}" required>
          <label>Related Skill</label>
          <select class="text-input" id="pj-skill">
            <option value="">General</option>
            ${state.career.map((s) => `<option value="${esc(s.id)}"${existing && existing.skillId === s.id ? ' selected' : ''}>${esc(s.title)}</option>`).join('')}
          </select>
          <label>Short Description</label>
          <input class="text-input" id="pj-desc" placeholder="What are you building?" value="${existing ? esc(existing.description || '') : ''}">
          <label>Status</label>
          <select class="text-input" id="pj-status">
            ${PROJECT_STATUSES.map((st) => `<option value="${st}"${(existing ? existing.status : 'Planned') === st ? ' selected' : ''}>${st}</option>`).join('')}
          </select>
          <label>Project URL (optional)</label>
          <input class="text-input" id="pj-url" type="url" placeholder="https://..." value="${existing && existing.url ? esc(existing.url) : ''}">
          <button class="primary-btn" type="submit">${isEdit ? 'Update Project' : 'Save Project'}</button>
        </form>
      `, (box) => {
        box.querySelector('#f-proj').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#pj-title').value.trim();
          if (!title) return;
          const payload = {
            title,
            skillId: box.querySelector('#pj-skill').value,
            description: box.querySelector('#pj-desc').value.trim(),
            status: box.querySelector('#pj-status').value,
            url: box.querySelector('#pj-url').value.trim()
          };
          if (isEdit) {
            Object.assign(existing, payload);
          } else {
            state.careerProjects.unshift({ id: `cp-${Date.now()}`, ...payload });
          }
          persist(); closeModal(); render();
          showToast(isEdit ? 'Project updated' : 'Project added');
        });
      });
    }

    const addSkillBtn = document.getElementById('btn-add-skill');
    if (addSkillBtn) addSkillBtn.addEventListener('click', () => openSkillModal(null));

    el.viewRoot.querySelectorAll('[data-skill-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const sk = state.career.find((s) => s.id === b.getAttribute('data-skill-edit'));
        if (sk) openSkillModal(sk);
      });
    });

    el.viewRoot.querySelectorAll('[data-skill-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-skill-del');
        const idx = state.career.findIndex((s) => s.id === id);
        if (idx === -1) return;
        const [removed] = state.career.splice(idx, 1);
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.career.splice(idx, 0, removed);
          persist(); render(); showToast('Skill restored');
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-skill-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const sk = state.career.find((s) => s.id === sel.getAttribute('data-skill-status'));
        if (!sk) return;
        sk.status = sel.value;
        if (sk.status === 'Completed') sk.progress = 100;
        persist(); render(); showToast('Status updated');
      });
    });

    el.viewRoot.querySelectorAll('[data-skill-detail]').forEach((b) => {
      b.addEventListener('click', () => {
        const sk = state.career.find((s) => s.id === b.getAttribute('data-skill-detail'));
        if (sk) openSkillResourcesModal(sk);
      });
    });

    el.viewRoot.querySelectorAll('[data-roadmap-move]').forEach((b) => {
      b.addEventListener('click', () => {
        const sk = state.career.find((s) => s.id === b.getAttribute('data-roadmap-move'));
        if (!sk) return;
        sk.status = b.getAttribute('data-roadmap-to');
        if (sk.status === 'Completed') sk.progress = 100;
        persist(); render(); showToast(`Moved to ${sk.status}`);
      });
    });

    const logStudyBtn = document.getElementById('btn-log-study');
    if (logStudyBtn) logStudyBtn.addEventListener('click', () => openStudyLogModal(0));

    const timerBtn = document.getElementById('btn-study-timer');
    if (timerBtn) {
      if (studyTimerStart && !studyTimerInterval) {
        studyTimerInterval = setInterval(() => {
          const disp = document.getElementById('study-timer-display');
          if (!disp || !studyTimerStart) return;
          const sec = Math.max(0, Math.floor((Date.now() - studyTimerStart) / 1000));
          disp.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        }, 1000);
      }
      timerBtn.addEventListener('click', () => {
        if (!studyTimerStart) {
          studyTimerStart = Date.now();
          render();
          showToast('Study timer started');
        } else {
          const mins = Math.max(1, Math.round((Date.now() - studyTimerStart) / 60000));
          studyTimerStart = null;
          if (studyTimerInterval) { clearInterval(studyTimerInterval); studyTimerInterval = null; }
          render();
          openStudyLogModal(mins);
        }
      });
    }

    el.viewRoot.querySelectorAll('[data-study-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-study-del');
        const idx = state.studyLogs.findIndex((l) => l.id === id);
        if (idx === -1) return;
        const [removed] = state.studyLogs.splice(idx, 1);
        const sk = state.career.find((s) => s.id === removed.skillId);
        if (sk) {
          sk.hours = Math.max(0, Math.round(((Number(sk.hours) || 0) - (Number(removed.minutes) || 0) / 60) * 10) / 10);
        }
        persist(); render();
        showToast('Study log deleted', () => {
          state.studyLogs.splice(idx, 0, removed);
          if (sk) sk.hours = Math.round(((Number(sk.hours) || 0) + (Number(removed.minutes) || 0) / 60) * 10) / 10;
          persist(); render(); showToast('Study log restored');
        });
      });
    });

    const addProjBtn = document.getElementById('btn-add-project');
    if (addProjBtn) addProjBtn.addEventListener('click', () => openProjectModal(null));

    el.viewRoot.querySelectorAll('[data-proj-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const pj = state.careerProjects.find((p) => p.id === b.getAttribute('data-proj-edit'));
        if (pj) openProjectModal(pj);
      });
    });

    el.viewRoot.querySelectorAll('[data-proj-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-proj-del');
        const idx = state.careerProjects.findIndex((p) => p.id === id);
        if (idx === -1) return;
        const [removed] = state.careerProjects.splice(idx, 1);
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.careerProjects.splice(idx, 0, removed);
          persist(); render(); showToast('Project restored');
        });
      });
    });

    // Reading actions
    function openBookModal(existing = null) {
      const isEdit = Boolean(existing);
      openModal(isEdit ? 'Edit Book' : 'Add Book', `
        <form class="form-stack" id="f-book">
          <label>Book Title</label>
          <input class="text-input" id="bk-title" placeholder="e.g. Atomic Habits" value="${existing ? esc(existing.title) : ''}" required>
          <label>Author</label>
          <input class="text-input" id="bk-author" placeholder="Author name" value="${existing ? esc(existing.author || '') : ''}">
          <label>Status</label>
          <select class="text-input" id="bk-status">
            ${BOOK_STATUSES.map((st) => `<option value="${st}"${(existing ? existing.status : 'Currently Reading') === st ? ' selected' : ''}>${st}</option>`).join('')}
          </select>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Pages Read</label>
              <input class="text-input" id="bk-read" type="number" min="0" value="${existing ? (existing.pagesRead || 0) : 0}">
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Total Pages</label>
              <input class="text-input" id="bk-total" type="number" min="1" value="${existing ? (existing.totalPages || 250) : 250}" required>
            </div>
          </div>
          <label>Favourite Quote or Takeaway (optional)</label>
          <input class="text-input" id="bk-quote" placeholder="A memorable line or insight" value="${existing ? esc(existing.quote || '') : ''}">
          <button class="primary-btn" type="submit">${isEdit ? 'Update Book' : 'Save Book'}</button>
        </form>
      `, (box) => {
        box.querySelector('#f-book').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#bk-title').value.trim();
          if (!title) return;
          const totalPages = Math.max(1, Number(box.querySelector('#bk-total').value) || 1);
          const status = box.querySelector('#bk-status').value;
          const rawRead = Math.max(0, Math.min(totalPages, Number(box.querySelector('#bk-read').value) || 0));
          const pagesRead = status === 'Completed' ? totalPages : rawRead;
          const payload = {
            title,
            author: box.querySelector('#bk-author').value.trim() || 'Unknown',
            status,
            pagesRead,
            totalPages,
            quote: box.querySelector('#bk-quote').value.trim()
          };
          if (isEdit) Object.assign(existing, payload);
          else state.books.unshift({ id: `b-${Date.now()}`, ...payload });
          persist(); closeModal(); render();
          showToast(isEdit ? 'Book updated' : 'Book added');
        });
      });
    }

    const addBookBtn = document.getElementById('btn-add-book');
    if (addBookBtn) addBookBtn.addEventListener('click', () => openBookModal(null));

    const readingGoalBtn = document.getElementById('btn-reading-goal');
    if (readingGoalBtn) {
      readingGoalBtn.addEventListener('click', () => {
        openModal('Annual Reading Goal', `
          <form class="form-stack" id="f-rgoal">
            <label>Books to read in ${YEAR}</label>
            <input class="text-input" id="rg-num" type="number" min="1" max="200" value="${state.readingGoal || 12}" required>
            <button class="primary-btn" type="submit">Save Goal</button>
          </form>
        `, (box) => {
          box.querySelector('#f-rgoal').addEventListener('submit', (e) => {
            e.preventDefault();
            state.readingGoal = Math.max(1, Number(box.querySelector('#rg-num').value) || 12);
            persist(); closeModal(); render(); showToast('Reading goal updated');
          });
        });
      });
    }

    el.viewRoot.querySelectorAll('[data-book-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const bk = state.books.find((x) => x.id === b.getAttribute('data-book-edit'));
        if (bk) openBookModal(bk);
      });
    });

    el.viewRoot.querySelectorAll('[data-book-page]').forEach((b) => {
      b.addEventListener('click', () => {
        const bk = state.books.find((x) => x.id === b.getAttribute('data-book-page'));
        if (!bk) return;
        openModal(`Update Page · ${bk.title}`, `
          <form class="form-stack" id="f-bk-pg">
            <label>Current Page (out of ${bk.totalPages})</label>
            <input class="text-input" id="bkp-val" type="number" min="0" max="${bk.totalPages}" value="${bk.pagesRead || 0}" required>
            <button class="primary-btn" type="submit">Save Progress</button>
          </form>
        `, (box) => {
          box.querySelector('#f-bk-pg').addEventListener('submit', (e) => {
            e.preventDefault();
            const val = Math.max(0, Math.min(bk.totalPages, Number(box.querySelector('#bkp-val').value) || 0));
            bk.pagesRead = val;
            if (val >= bk.totalPages) bk.status = 'Completed';
            else if (val > 0 && bk.status === 'Want to Read') bk.status = 'Currently Reading';
            persist(); closeModal(); render(); showToast('Reading progress updated');
          });
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-book-status]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const bk = state.books.find((x) => x.id === sel.getAttribute('data-book-status'));
        if (!bk) return;
        bk.status = sel.value;
        if (bk.status === 'Completed') bk.pagesRead = bk.totalPages;
        persist(); render(); showToast('Book status updated');
      });
    });

    el.viewRoot.querySelectorAll('[data-book-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-book-del');
        const idx = state.books.findIndex((x) => x.id === id);
        if (idx === -1) return;
        const [removed] = state.books.splice(idx, 1);
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.books.splice(idx, 0, removed);
          persist(); render(); showToast('Book restored');
        });
      });
    });

    // Mood & Energy actions
    el.viewRoot.querySelectorAll('[data-mood-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        ensureDay(selectedKey).mood = b.getAttribute('data-mood-pick');
        persist(); render(); showToast('Mood saved');
      });
    });

    el.viewRoot.querySelectorAll('[data-energy-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        ensureDay(selectedKey).energy = Number(b.getAttribute('data-energy-pick')) || 3;
        persist(); render(); showToast('Energy saved');
      });
    });

    const moodNoteForm = document.getElementById('f-mood-note');
    if (moodNoteForm) {
      moodNoteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        ensureDay(selectedKey).moodNote = document.getElementById('inp-mood-note').value.trim();
        persist(); render(); showToast('Check-in note saved');
      });
    }

    el.viewRoot.querySelectorAll('[data-mood-day]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedKey = b.getAttribute('data-mood-day');
        render();
      });
    });

    // Journal actions
    const toggleJWrite = document.getElementById('btn-toggle-journal-write');
    if (toggleJWrite) {
      toggleJWrite.addEventListener('click', () => {
        journalComposerOpen = !journalComposerOpen;
        render();
      });
    }

    el.viewRoot.querySelectorAll('[data-journal-prompt]').forEach((b) => {
      b.addEventListener('click', () => {
        const pr = b.getAttribute('data-journal-prompt');
        const pInp = document.getElementById('j-prompt');
        const tArea = document.getElementById('j-text');
        if (pInp) pInp.value = pr;
        if (tArea) {
          if (!tArea.value.trim()) tArea.placeholder = pr;
          tArea.focus();
        }
      });
    });

    const jWriteForm = document.getElementById('f-journal-write');
    if (jWriteForm) {
      jWriteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        ensureJournalEntries();
        const text = document.getElementById('j-text').value.trim();
        const prompt = document.getElementById('j-prompt').value.trim();
        if (!text) return;
        state.journalEntries.unshift({ id: `j-${Date.now()}`, date: selectedKey, prompt, text });
        const dRec = ensureDay(selectedKey);
        if (!dRec.oneLine) dRec.oneLine = text.slice(0, 120);
        journalComposerOpen = false;
        persist(); render(); showToast('Journal entry saved');
      });
    }

    const jSearchInp = document.getElementById('inp-journal-search');
    if (jSearchInp) {
      jSearchInp.addEventListener('input', () => {
        journalSearch = jSearchInp.value;
        render();
        const nextInp = document.getElementById('inp-journal-search');
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
        }
      });
    }

    el.viewRoot.querySelectorAll('[data-journal-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const entry = state.journalEntries.find((j) => j.id === b.getAttribute('data-journal-edit'));
        if (!entry) return;
        openModal('Edit Journal Entry', `
          <form class="form-stack" id="f-j-edit">
            <label>Date</label>
            <input class="text-input" id="je-date" type="date" value="${esc(entry.date)}" required>
            <label>Entry</label>
            <textarea class="journal-textarea" id="je-text" required>${esc(entry.text)}</textarea>
            <button class="primary-btn" type="submit">Update Entry</button>
          </form>
        `, (box) => {
          box.querySelector('#f-j-edit').addEventListener('submit', (e) => {
            e.preventDefault();
            entry.date = box.querySelector('#je-date').value || entry.date;
            entry.text = box.querySelector('#je-text').value.trim();
            persist(); closeModal(); render(); showToast('Journal entry updated');
          });
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-journal-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-journal-del');
        const idx = state.journalEntries.findIndex((j) => j.id === id);
        if (idx === -1) return;
        const [removed] = state.journalEntries.splice(idx, 1);
        persist(); render();
        showToast('Journal entry deleted', () => {
          state.journalEntries.splice(idx, 0, removed);
          persist(); render(); showToast('Journal entry restored');
        });
      });
    });

    // 1% Better actions
    const opForm = document.getElementById('f-one-percent');
    if (opForm) {
      opForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = document.getElementById('op-text').value.trim();
        const category = document.getElementById('op-cat').value;
        const date = document.getElementById('op-date').value || selectedKey;
        if (!text) return;
        state.onePercent.unshift({ id: `op-${Date.now()}`, date, category, text });
        persist(); render(); showToast('1% improvement logged');
      });
    }

    el.viewRoot.querySelectorAll('[data-op-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = state.onePercent.find((x) => x.id === b.getAttribute('data-op-edit'));
        if (!item) return;
        openModal('Edit 1% Improvement', `
          <form class="form-stack" id="f-op-edit">
            <label>Improvement</label>
            <input class="text-input" id="ope-text" value="${esc(item.text)}" required>
            <label>Category</label>
            <select class="text-input" id="ope-cat">
              ${ONE_PERCENT_CATS.map((c) => `<option value="${c}"${(item.category || 'Personal') === c ? ' selected' : ''}>${c}</option>`).join('')}
            </select>
            <label>Date</label>
            <input class="text-input" id="ope-date" type="date" value="${esc(item.date)}" required>
            <button class="primary-btn" type="submit">Update</button>
          </form>
        `, (box) => {
          box.querySelector('#f-op-edit').addEventListener('submit', (e) => {
            e.preventDefault();
            item.text = box.querySelector('#ope-text').value.trim();
            item.category = box.querySelector('#ope-cat').value;
            item.date = box.querySelector('#ope-date').value || item.date;
            persist(); closeModal(); render(); showToast('Improvement updated');
          });
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-op-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-op-del');
        const idx = state.onePercent.findIndex((x) => x.id === id);
        if (idx === -1) return;
        const [removed] = state.onePercent.splice(idx, 1);
        persist(); render();
        showToast('Entry deleted', () => {
          state.onePercent.splice(idx, 0, removed);
          persist(); render(); showToast('Entry restored');
        });
      });
    });

    // Weekly Reflection actions
    el.viewRoot.querySelectorAll('[data-wr-rate]').forEach((b) => {
      b.addEventListener('click', () => {
        const val = Number(b.getAttribute('data-wr-rate')) || 4;
        const hidden = document.getElementById('wr-rating');
        if (hidden) hidden.value = String(val);
        el.viewRoot.querySelectorAll('[data-wr-rate]').forEach((btn) => {
          btn.classList.toggle('active', Number(btn.getAttribute('data-wr-rate')) === val);
        });
      });
    });

    const wrForm = document.getElementById('f-weekly-ref');
    if (wrForm) {
      wrForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const wk = getWeekInfoForDate(selectedKey);
        const wins = document.getElementById('wr-wins').value.trim();
        const lesson = document.getElementById('wr-lesson').value.trim();
        const focus = document.getElementById('wr-focus').value.trim();
        const rating = Number(document.getElementById('wr-rating').value) || 4;
        const existing = state.reflections.find((r) => r.weekStart === wk.startKey);
        if (existing) {
          existing.wins = wins;
          existing.lesson = lesson;
          existing.focus = focus;
          existing.rating = rating;
          existing.week = wk.label;
        } else {
          state.reflections.unshift({
            id: `wr-${Date.now()}`,
            weekStart: wk.startKey,
            week: wk.label,
            rating,
            wins,
            lesson,
            focus
          });
        }
        persist(); render(); showToast('Weekly reflection saved');
      });
    }

    el.viewRoot.querySelectorAll('[data-wr-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const ref = state.reflections.find((r) => r.id === b.getAttribute('data-wr-edit'));
        if (!ref) return;
        openModal(`Edit · ${ref.week}`, `
          <form class="form-stack" id="f-wr-edit">
            <label>Wins</label>
            <textarea class="journal-textarea" id="wre-wins" style="min-height:60px" required>${esc(ref.wins || '')}</textarea>
            <label>Lessons</label>
            <textarea class="journal-textarea" id="wre-lesson" style="min-height:60px" required>${esc(ref.lesson || '')}</textarea>
            <label>Next Focus</label>
            <textarea class="journal-textarea" id="wre-focus" style="min-height:60px" required>${esc(ref.focus || '')}</textarea>
            <label>Satisfaction Rating (1–5)</label>
            <input class="text-input" id="wre-rating" type="number" min="1" max="5" value="${ref.rating || 4}" required>
            <button class="primary-btn" type="submit">Update Reflection</button>
          </form>
        `, (box) => {
          box.querySelector('#f-wr-edit').addEventListener('submit', (e) => {
            e.preventDefault();
            ref.wins = box.querySelector('#wre-wins').value.trim();
            ref.lesson = box.querySelector('#wre-lesson').value.trim();
            ref.focus = box.querySelector('#wre-focus').value.trim();
            ref.rating = Math.max(1, Math.min(5, Number(box.querySelector('#wre-rating').value) || 4));
            persist(); closeModal(); render(); showToast('Reflection updated');
          });
        });
      });
    });

    el.viewRoot.querySelectorAll('[data-wr-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-wr-del');
        const idx = state.reflections.findIndex((r) => r.id === id);
        if (idx === -1) return;
        const [removed] = state.reflections.splice(idx, 1);
        persist(); render();
        showToast('Reflection deleted', () => {
          state.reflections.splice(idx, 0, removed);
          persist(); render(); showToast('Reflection restored');
        });
      });
    });

    // Memories actions
    function openMemoryModal(existing = null) {
      const isEdit = Boolean(existing);
      let pendingPhoto = existing ? (existing.photoDataUrl || '') : '';
      openModal(isEdit ? 'Edit Memory' : 'Add Memory', `
        <form class="form-stack" id="f-memory">
          <label>Memory Title</label>
          <input class="text-input" id="mem-title" placeholder="e.g. First sunrise walk of 2027" value="${existing ? esc(existing.title) : ''}" required>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div>
              <label style="font-size:12px;color:var(--muted)">Date</label>
              <input class="text-input" id="mem-date" type="date" value="${existing ? esc(existing.date) : selectedKey}" required>
            </div>
            <div>
              <label style="font-size:12px;color:var(--muted)">Category / Mood</label>
              <select class="text-input" id="mem-mood">
                <option value="">None</option>
                ${MEMORY_MOODS.map((m) => `<option value="${m}"${existing && existing.mood === m ? ' selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
          </div>
          <label>Description</label>
          <textarea class="journal-textarea" id="mem-note" style="min-height:84px" placeholder="What made this moment worth keeping?">${existing ? esc(existing.note || '') : ''}</textarea>
          <label>Photograph (optional, stored on device)</label>
          <input class="text-input" id="mem-photo" type="file" accept="image/*">
          <button class="primary-btn" type="submit">${isEdit ? 'Update Memory' : 'Save Memory'}</button>
        </form>
      `, (box) => {
        const photoInp = box.querySelector('#mem-photo');
        photoInp.addEventListener('change', (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => { pendingPhoto = String(reader.result); };
          reader.readAsDataURL(file);
        });
        box.querySelector('#f-memory').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#mem-title').value.trim();
          if (!title) return;
          const payload = {
            title,
            date: box.querySelector('#mem-date').value || selectedKey,
            mood: box.querySelector('#mem-mood').value,
            note: box.querySelector('#mem-note').value.trim(),
            photoDataUrl: pendingPhoto || ''
          };
          if (isEdit) Object.assign(existing, payload);
          else state.memories.unshift({ id: `mem-${Date.now()}`, ...payload });
          persist(); closeModal(); render();
          showToast(isEdit ? 'Memory updated' : 'Memory saved');
        });
      });
    }

    const addMemBtn = document.getElementById('btn-add-memory');
    if (addMemBtn) addMemBtn.addEventListener('click', () => openMemoryModal(null));

    el.viewRoot.querySelectorAll('[data-mem-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const m = state.memories.find((x) => x.id === b.getAttribute('data-mem-edit'));
        if (m) openMemoryModal(m);
      });
    });

    el.viewRoot.querySelectorAll('[data-mem-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-mem-del');
        const idx = state.memories.findIndex((x) => x.id === id);
        if (idx === -1) return;
        const [removed] = state.memories.splice(idx, 1);
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.memories.splice(idx, 0, removed);
          persist(); render(); showToast('Memory restored');
        });
      });
    });

    // Dream Board actions
    function openDreamModal(existing = null) {
      const isEdit = Boolean(existing);
      const curTag = existing ? (existing.tag || 'Vision') : 'Health';
      const cats = DREAM_CATEGORIES.includes(curTag) ? DREAM_CATEGORIES : [curTag, ...DREAM_CATEGORIES];
      openModal(isEdit ? 'Edit Dream' : 'Add Dream', `
        <form class="form-stack" id="f-dream">
          <label>Dream Title</label>
          <input class="text-input" id="dr-title" placeholder="e.g. Solo Coastal Trip" value="${existing ? esc(existing.title) : ''}" required>
          <label>Category</label>
          <select class="text-input" id="dr-tag">
            ${cats.map((c) => `<option value="${esc(c)}"${curTag === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <label>Short Note (optional)</label>
          <textarea class="journal-textarea" id="dr-note" style="min-height:72px" placeholder="Why this matters to you in 2027...">${existing ? esc(existing.note || '') : ''}</textarea>
          <button class="primary-btn" type="submit">${isEdit ? 'Update Dream' : 'Save Dream'}</button>
        </form>
      `, (box) => {
        box.querySelector('#f-dream').addEventListener('submit', (e) => {
          e.preventDefault();
          const title = box.querySelector('#dr-title').value.trim();
          if (!title) return;
          const payload = {
            title,
            tag: box.querySelector('#dr-tag').value || 'Vision',
            note: box.querySelector('#dr-note').value.trim()
          };
          if (isEdit) Object.assign(existing, payload);
          else state.dreams.unshift({ id: `d-${Date.now()}`, ...payload });
          persist(); closeModal(); render();
          showToast(isEdit ? 'Dream updated' : 'Dream added');
        });
      });
    }

    const addDreamBtn = document.getElementById('btn-add-dream');
    if (addDreamBtn) addDreamBtn.addEventListener('click', () => openDreamModal(null));

    el.viewRoot.querySelectorAll('[data-dream-edit]').forEach((b) => {
      b.addEventListener('click', () => {
        const d = state.dreams.find((x) => x.id === b.getAttribute('data-dream-edit'));
        if (d) openDreamModal(d);
      });
    });

    el.viewRoot.querySelectorAll('[data-dream-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-dream-del');
        const idx = state.dreams.findIndex((x) => x.id === id);
        if (idx === -1) return;
        const [removed] = state.dreams.splice(idx, 1);
        persist(); render();
        showToast(`Deleted "${removed.title}"`, () => {
          state.dreams.splice(idx, 0, removed);
          persist(); render(); showToast('Dream restored');
        });
      });
    });

    // Generic quick-add actions for list sections
    el.viewRoot.querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => {
        const act = b.dataset.action;
        openModal('Add Item', `
          <form class="form-stack" id="f-gen">
            <input class="text-input" id="gen-title" placeholder="Title" required>
            <input class="text-input" id="gen-sub" placeholder="Details / Date / Author">
            <button class="primary-btn" type="submit">Save</button>
          </form>
        `, (box) => {
          box.querySelector('#f-gen').addEventListener('submit', (e) => {
            e.preventDefault();
            const t = box.querySelector('#gen-title').value.trim();
            const s = box.querySelector('#gen-sub').value.trim();
            if (act === 'add-career') state.career.unshift({ id: `c-${Date.now()}`, title: t, status: s || 'Active', hours: 1 });
            if (act === 'add-book') state.books.unshift({ id: `b-${Date.now()}`, title: t, author: s || 'Author', pagesRead: 0, totalPages: 250, status: 'Reading' });
            if (act === 'add-one-percent') state.onePercent.unshift({ id: `op-${Date.now()}`, date: selectedKey, text: t });
            if (act === 'add-reflection') state.reflections.unshift({ id: `wr-${Date.now()}`, week: t, wins: s, lesson: '', focus: '' });
            if (act === 'add-memory') state.memories.unshift({ id: `mem-${Date.now()}`, date: selectedKey, title: t, note: s });
            if (act === 'add-dream') state.dreams.unshift({ id: `d-${Date.now()}`, title: t, tag: s || 'Vision' });
            if (act === 'add-countdown') state.countdowns.unshift({ id: `cd-${Date.now()}`, title: t, date: s || '2027-12-31' });
            if (act === 'add-capsule') state.timeCapsules.unshift({ id: `tc-${Date.now()}`, title: t, unlockDate: '2027-12-31', message: s });
            if (act === 'add-timeline') state.timeline.unshift({ id: `lt-${Date.now()}`, date: '2027', title: t, detail: s });
            persist(); closeModal(); render(); showToast('Saved');
          });
        });
      });
    });
  }

  function initTileInteractions() {
    el.viewRoot.querySelectorAll('.interactive-tile').forEach((tile) => {
      const col = tile.dataset.collection;
      const itemId = tile.dataset.itemId;
      const delBtn = tile.querySelector('.tile-delete-x');

      if (delBtn) {
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          deleteItemWithUndo(col, itemId);
        });
      }

      let pressTimer = null;
      let startX = 0;
      let startY = 0;

      tile.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.tile-delete-x')) return;
        if (e.button && e.button !== 0) return;
        startX = e.clientX;
        startY = e.clientY;

        if (editMode) {
          activeDrag = { tile, col, itemId, pointerId: e.pointerId };
          tile.classList.add('tile-dragging');
          return;
        }

        pressTimer = setTimeout(() => {
          pressTimer = null;
          editMode = true;
          suppressNextClick = true;
          setTimeout(() => { suppressNextClick = false; }, 350);
          render();
          showToast('Arrange mode: drag tiles or tap ✕');
        }, 460);
      });

      tile.addEventListener('pointermove', (e) => {
        if (pressTimer) {
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
            clearTimeout(pressTimer);
            pressTimer = null;
          }
        }
      });

      const cancelPress = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };

      tile.addEventListener('pointerup', cancelPress);
      tile.addEventListener('pointercancel', cancelPress);
    });
  }

  window.addEventListener('pointermove', (e) => {
    if (!activeDrag || !editMode) return;
    const { tile, col, itemId } = activeDrag;
    e.preventDefault();
    const siblings = Array.from(el.viewRoot.querySelectorAll(`.interactive-tile[data-collection="${col}"]`));
    const targetTile = siblings.find((sib) => {
      if (sib === tile) return false;
      const r = sib.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (targetTile) {
      const arr = getCollectionArray(col);
      const fromIdx = arr.findIndex((x) => x.id === itemId);
      const toIdx = arr.findIndex((x) => x.id === targetTile.dataset.itemId);
      if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
        const [moved] = arr.splice(fromIdx, 1);
        arr.splice(toIdx, 0, moved);
        const parent = tile.parentNode;
        if (parent === targetTile.parentNode) {
          if (fromIdx < toIdx) {
            parent.insertBefore(tile, targetTile.nextSibling);
          } else {
            parent.insertBefore(tile, targetTile);
          }
        }
        persist();
      }
    }
  }, { passive: false });

  function finishActiveDrag() {
    if (!activeDrag) return;
    activeDrag.tile.classList.remove('tile-dragging');
    activeDrag = null;
    render();
  }

  window.addEventListener('pointerup', finishActiveDrag);
  window.addEventListener('pointercancel', finishActiveDrag);

  // Global bindings
  el.btnOpenDrawer.addEventListener('click', openDrawer);
  el.btnCloseDrawer.addEventListener('click', closeDrawer);
  el.backdrop.addEventListener('click', closeDrawer);
  el.btnCloseModal.addEventListener('click', closeModal);
  el.modal.addEventListener('click', (e) => { if (e.target === el.modal) closeModal(); });
  el.btnPondTheme.addEventListener('click', () => navigate('settings'));
  el.btnPondExpand.addEventListener('click', () => {
    el.pondBanner.classList.add('pond-fullscreen');
    el.btnPondMinimize.classList.remove('hidden');
    if (pond) setTimeout(() => pond.resize(), 20);
  });
  el.btnPondMinimize.addEventListener('click', () => {
    el.pondBanner.classList.remove('pond-fullscreen');
    el.btnPondMinimize.classList.add('hidden');
    if (pond) setTimeout(() => pond.resize(), 20);
  });
  el.btnJumpToday.addEventListener('click', () => { selectedKey = getDefault2027Key(); navigate('planner'); });
  el.btnPrevWeek.addEventListener('click', () => { selectedKey = toKey(clamp2027(addDays(parseKey(selectedKey), -7))); render(); });
  el.btnNextWeek.addEventListener('click', () => { selectedKey = toKey(clamp2027(addDays(parseKey(selectedKey), 7))); render(); });
  el.bottomBtns.forEach((b) => b.addEventListener('click', () => navigate(b.dataset.nav)));

  // Init Pond & App
  pond = new window.KoiPond(el.pondCanvas, (fish) => {
    if (!fish) {
      applyTheme();
      if (activeView === 'settings') render();
      return;
    }
    const status = fish.dead
      ? `Dormant (revive ${fish.reviveRun}/3 days)`
      : fish.fedToday
        ? `Fed today · ${fish.totalFed}/365d`
        : `Hungry · ${fish.totalFed}/365d`;
    el.pondCaption.textContent = `${fish.emoji || '🐟'} ${fish.name} · ${status}`;
    showToast(`${fish.emoji || '🐟'} ${fish.name}: ${status}`);
    if (activeView === 'settings') render();
  });
  applyTheme();
  syncPondHabits();
  pond.start();
  buildLeftNav();
  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();
