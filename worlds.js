(() => {
  'use strict';

  const STAGE_NAMES = [
    'Initial Stage',
    'Stage 1',
    'Stage 2',
    'Stage 3',
    'Fully Evolved'
  ];

  const DECAY_LABELS = [
    'Thriving',
    'Slight Decay (1–2d missed)',
    'Moderate Decay (3–4d missed)',
    'Critical (5–6d missed)',
    'Dormant (7+d missed)'
  ];

  const BALLOON_PALETTES = [
    ['#FF6B6B', '#FFD166', '#F4845F'],
    ['#4ECDC4', '#A8E6CF', '#2EC4B6'],
    ['#A78BFA', '#F472B6', '#7C3AED'],
    ['#F59E0B', '#FDE68A', '#EA580C'],
    ['#38BDF8', '#BAE6FD', '#0284C7']
  ];

  function parseUTC(key) {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function prevDateKey(key) {
    const dt = new Date(parseUTC(key) - 86400000);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }

  function computeHabitWorldMetrics(habit, days, referenceKey) {
    const allCompleted = Object.keys(days || {})
      .filter((k) => (days[k].completed || []).includes(habit.id))
      .sort();

    const completedUpToRef = allCompleted.filter((k) => k <= referenceKey);
    const lifetimeCount = allCompleted.length;
    const completedToday = completedUpToRef.length > 0 && completedUpToRef[completedUpToRef.length - 1] === referenceKey;

    let missedDays = 0;
    if (completedUpToRef.length > 0) {
      const lastKey = completedUpToRef[completedUpToRef.length - 1];
      missedDays = Math.max(0, Math.round((parseUTC(referenceKey) - parseUTC(lastKey)) / 86400000));
    }

    // Consecutive streak ending at referenceKey (if completedToday), or 0 if missed
    let currentStreak = 0;
    if (completedToday) {
      const set = new Set(completedUpToRef);
      let cursor = referenceKey;
      while (set.has(cursor)) {
        currentStreak += 1;
        cursor = prevDateKey(cursor);
      }
    }

    // Growth stage from consecutive streak
    let stage = 0;
    if (currentStreak >= 30) stage = 4;
    else if (currentStreak >= 21) stage = 3;
    else if (currentStreak >= 14) stage = 2;
    else if (currentStreak >= 7) stage = 1;

    // Decay level from missed calendar days
    let decayLevel = 0;
    if (missedDays >= 7) decayLevel = 4;
    else if (missedDays >= 5) decayLevel = 3;
    else if (missedDays >= 3) decayLevel = 2;
    else if (missedDays >= 1) decayLevel = 1;

    // Smooth continuous progress (0..1)
    const streakNorm = Math.min(1, currentStreak / 30);
    const lifetimeBoost = Math.min(0.18, lifetimeCount * 0.004);
    const rawGrowth = Math.min(1, streakNorm * 0.9 + lifetimeBoost);
    const decayMultipliers = [1, 0.8, 0.52, 0.26, 0.07];
    const vitality = Math.max(0.06, rawGrowth * decayMultipliers[decayLevel] + (decayLevel === 0 ? 0.14 : 0));

    return {
      ...habit,
      env: habit.env || 'moon',
      lifetimeCount,
      completedToday,
      currentStreak,
      missedDays,
      stage,
      stageLabel: STAGE_NAMES[stage],
      decayLevel,
      decayLabel: DECAY_LABELS[decayLevel],
      growthNorm: Math.min(1, rawGrowth),
      vitality: Math.min(1, vitality)
    };
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderMoonGarden(habits, justCompletedId) {
    const stars = Array.from({ length: 28 }, (_, i) => {
      const x = ((i * 37 + 13) % 96) + 2;
      const y = ((i * 53 + 7) % 72) + 4;
      const r = (i % 3 === 0 ? 1.5 : 0.9);
      const delay = (i * 0.35).toFixed(2);
      return `<circle cx="${x}%" cy="${y}%" r="${r}" fill="#FFF9E6" opacity="0.65" class="world-star" style="animation-delay:${delay}s"/>`;
    }).join('');

    const nodes = habits.length === 0
      ? `<div class="world-empty">Add a habit assigned to <strong>Moon Garden</strong> to grow your first moon.</div>`
      : habits.map((h, idx) => {
          const illum = Math.max(0.08, Math.min(1, 0.18 + h.growthNorm * 0.82));
          const decayDim = [1, 0.78, 0.48, 0.24, 0.08][h.decayLevel];
          const brightness = (illum * decayDim).toFixed(2);
          const haloR = (28 + h.growthNorm * 22) * decayDim;
          // Phase offset for crescent -> half -> gibbous -> full
          const maskShift = (1 - h.growthNorm) * 26;
          const uid = `m-${h.id.replace(/[^a-z0-9]/gi, '')}-${idx}`;
          const flash = justCompletedId === h.id ? ' world-just-completed' : '';

          return `
            <button type="button" class="world-obj-card moon-obj decay-${h.decayLevel}${h.completedToday ? ' is-done' : ''}${flash}" data-world-complete="${h.id}">
              <svg viewBox="0 0 100 90" class="world-obj-svg" aria-hidden="true">
                <defs>
                  <radialGradient id="halo-${uid}">
                    <stop offset="0%" stop-color="#FFF5CC" stop-opacity="${(0.55 * brightness).toFixed(2)}"/>
                    <stop offset="60%" stop-color="#FFE699" stop-opacity="${(0.18 * brightness).toFixed(2)}"/>
                    <stop offset="100%" stop-color="#FFE699" stop-opacity="0"/>
                  </radialGradient>
                  <mask id="phase-${uid}">
                    <rect width="100" height="90" fill="black"/>
                    <circle cx="50" cy="44" r="21" fill="white"/>
                    ${h.growthNorm < 0.96 ? `<circle cx="${(50 - maskShift).toFixed(1)}" cy="42" r="20" fill="black"/>` : ''}
                  </mask>
                </defs>
                <circle cx="50" cy="44" r="${(21 + haloR).toFixed(1)}" fill="url(#halo-${uid})"/>
                <circle cx="50" cy="44" r="21" fill="#182342" opacity="0.7"/>
                <g mask="url(#phase-${uid})" opacity="${brightness}">
                  <circle cx="50" cy="44" r="21" fill="#F4F6FC"/>
                  <circle cx="44" cy="39" r="3.2" fill="#DCE2F0" opacity="0.6"/>
                  <circle cx="56" cy="50" r="2.2" fill="#DCE2F0" opacity="0.5"/>
                  <circle cx="55" cy="35" r="1.6" fill="#DCE2F0" opacity="0.5"/>
                </g>
              </svg>
              <div class="world-obj-name">${esc(h.name)}</div>
              <div class="world-obj-meta">${h.currentStreak}d streak · ${h.lifetimeCount} total</div>
              <div class="world-obj-badge">${h.decayLevel > 0 ? h.decayLabel : h.stageLabel}</div>
            </button>
          `;
        }).join('');

    return `
      <div class="world-stage world-moon">
        <svg class="world-backdrop-svg" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
          ${stars}
          <path d="M0 205 Q100 175 210 198 T400 190 L400 220 L0 220 Z" fill="#060A17"/>
        </svg>
        <div class="world-header-bar">
          <div><strong>🌙 Moon Garden</strong><span>Tap any moon to complete today</span></div>
        </div>
        <div class="world-objects-grid">${nodes}</div>
      </div>
    `;
  }

  function renderFireflyGarden(habits, justCompletedId) {
    const nodes = habits.length === 0
      ? `<div class="world-empty">Add a habit assigned to <strong>Firefly Garden</strong> to hatch your first firefly.</div>`
      : habits.map((h, idx) => {
          const decayDim = [1, 0.76, 0.45, 0.25, 0.04][h.decayLevel];
          const glowR = (16 + h.growthNorm * 28) * decayDim;
          const coreOpacity = h.decayLevel >= 4 ? 0.15 : (0.45 + h.growthNorm * 0.55) * decayDim;
          const uid = `f-${h.id.replace(/[^a-z0-9]/gi, '')}-${idx}`;
          const flash = justCompletedId === h.id ? ' world-just-completed' : '';
          const floatDelay = (idx * 0.6).toFixed(2);

          return `
            <button type="button" class="world-obj-card firefly-obj decay-${h.decayLevel}${h.completedToday ? ' is-done' : ''}${flash}" data-world-complete="${h.id}">
              <svg viewBox="0 0 100 90" class="world-obj-svg firefly-float" style="animation-delay:${floatDelay}s" aria-hidden="true">
                <defs>
                  <radialGradient id="fglow-${uid}">
                    <stop offset="0%" stop-color="#FFE680" stop-opacity="${(0.95 * decayDim).toFixed(2)}"/>
                    <stop offset="45%" stop-color="#F5B700" stop-opacity="${(0.35 * decayDim).toFixed(2)}"/>
                    <stop offset="100%" stop-color="#F5B700" stop-opacity="0"/>
                  </radialGradient>
                </defs>
                <circle cx="50" cy="45" r="${glowR.toFixed(1)}" fill="url(#fglow-${uid})"/>
                ${h.growthNorm >= 0.7 && h.decayLevel < 3 ? `
                  <circle cx="34" cy="30" r="1.4" fill="#FFE885" opacity="0.8"/>
                  <circle cx="68" cy="34" r="1.2" fill="#FFE885" opacity="0.7"/>
                  <circle cx="62" cy="60" r="1.5" fill="#FFE885" opacity="0.75"/>
                ` : ''}
                <!-- Wings -->
                <ellipse cx="44" cy="39" rx="7" ry="3.2" transform="rotate(-25 44 39)" fill="rgba(220,245,235,0.45)"/>
                <ellipse cx="56" cy="39" rx="7" ry="3.2" transform="rotate(25 56 39)" fill="rgba(220,245,235,0.45)"/>
                <!-- Body & Lantern -->
                <ellipse cx="50" cy="45" rx="4.2" ry="6.5" fill="#2A3A2E"/>
                <circle cx="50" cy="49" r="${(3.6 + h.growthNorm * 2.2).toFixed(1)}" fill="#FFE36E" opacity="${coreOpacity.toFixed(2)}"/>
              </svg>
              <div class="world-obj-name">${esc(h.name)}</div>
              <div class="world-obj-meta">${h.currentStreak}d streak · ${h.lifetimeCount} total</div>
              <div class="world-obj-badge">${h.decayLevel > 0 ? h.decayLabel : h.stageLabel}</div>
            </button>
          `;
        }).join('');

    return `
      <div class="world-stage world-firefly">
        <svg class="world-backdrop-svg" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 220 L0 185 Q40 155 75 190 T160 180 T260 192 T350 175 L400 188 L400 220 Z" fill="#05140D"/>
          <path d="M18 220 Q28 165 44 220 M65 220 Q80 150 96 220 M310 220 Q328 158 345 220" stroke="#0C2B1B" stroke-width="4" fill="none"/>
        </svg>
        <div class="world-header-bar">
          <div><strong>✨ Firefly Garden</strong><span>Tap any firefly to complete today</span></div>
        </div>
        <div class="world-objects-grid">${nodes}</div>
      </div>
    `;
  }

  function renderBalloonSky(habits, justCompletedId) {
    const nodes = habits.length === 0
      ? `<div class="world-empty">Add a habit assigned to <strong>Balloon Sky</strong> to launch your first balloon.</div>`
      : habits.map((h, idx) => {
          const pal = BALLOON_PALETTES[idx % BALLOON_PALETTES.length];
          // Altitude: 0 days = bottom (0px lift), 30 days = top (+46px lift); decay lowers it
          const decayLift = [1, 0.85, 0.55, 0.25, 0.05][h.decayLevel];
          const liftPx = Math.round(h.growthNorm * 44 * decayLift);
          const flash = justCompletedId === h.id ? ' world-just-completed' : '';
          const swayDelay = (idx * 0.7).toFixed(2);

          return `
            <button type="button" class="world-obj-card balloon-obj decay-${h.decayLevel}${h.completedToday ? ' is-done' : ''}${flash}" data-world-complete="${h.id}">
              <div class="balloon-altitude-track">
                <svg viewBox="0 0 100 100" class="world-obj-svg balloon-sway" style="transform:translateY(-${liftPx}px);animation-delay:${swayDelay}s" aria-hidden="true">
                  <!-- Envelope -->
                  <path d="M50 18 C30 18 24 40 36 60 L64 60 C76 40 70 18 50 18 Z" fill="${pal[0]}"/>
                  <path d="M50 18 C40 18 37 40 43 60 L57 60 C63 40 60 18 50 18 Z" fill="${pal[1]}"/>
                  <!-- Ropes & Basket -->
                  <line x1="40" y1="60" x2="43" y2="70" stroke="#7A5C3E" stroke-width="1.3"/>
                  <line x1="60" y1="60" x2="57" y2="70" stroke="#7A5C3E" stroke-width="1.3"/>
                  <rect x="42" y="70" width="16" height="10" rx="2.5" fill="#9C6B3F"/>
                </svg>
              </div>
              <div class="world-obj-name">${esc(h.name)}</div>
              <div class="world-obj-meta">${h.currentStreak}d streak · ${h.lifetimeCount} total</div>
              <div class="world-obj-badge">${h.decayLevel > 0 ? h.decayLabel : h.stageLabel}</div>
            </button>
          `;
        }).join('');

    return `
      <div class="world-stage world-balloon">
        <svg class="world-backdrop-svg" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
          <circle cx="348" cy="38" r="22" fill="#FFE58F" opacity="0.9"/>
          <g fill="#FFFFFF" opacity="0.72">
            <ellipse cx="76" cy="52" rx="34" ry="13"/>
            <ellipse cx="95" cy="48" rx="22" ry="11"/>
            <ellipse cx="245" cy="74" rx="40" ry="14"/>
            <ellipse cx="268" cy="68" rx="24" ry="11"/>
          </g>
          <path d="M0 198 Q120 180 230 196 T400 188 L400 220 L0 220 Z" fill="#8CC483" opacity="0.75"/>
        </svg>
        <div class="world-header-bar">
          <div><strong>🎈 Balloon Sky</strong><span>Tap any balloon to complete today</span></div>
        </div>
        <div class="world-objects-grid">${nodes}</div>
      </div>
    `;
  }

  window.HabitWorlds = {
    computeHabitWorldMetrics,
    renderMoonGarden,
    renderFireflyGarden,
    renderBalloonSky
  };
})();
