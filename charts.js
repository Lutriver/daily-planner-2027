(() => {
  'use strict';

  function renderGoalCircleSvg(percent) {
    const r = 24;
    const circ = 2 * Math.PI * r;
    const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
    const offset = circ * (1 - clamped / 100);
    return `
      <div class="goal-ring-wrap">
        <svg viewBox="0 0 60 60" class="goal-ring-svg" aria-hidden="true">
          <circle class="goal-ring-bg" cx="30" cy="30" r="${r}"></circle>
          <circle class="goal-ring-fill" cx="30" cy="30" r="${r}"
            stroke-dasharray="${circ.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"></circle>
        </svg>
        <span class="goal-ring-text">${clamped}%</span>
      </div>
    `;
  }

  function renderWeightChartSvg(weights, targetKg, selectedIdx = -1) {
    if (!weights || weights.length === 0) {
      return '<p class="muted-text">Log your first body weight entry to see the trend.</p>';
    }
    const w = 320;
    const h = 154;
    const padL = 36;
    const padR = 14;
    const padT = 18;
    const padB = 26;

    const vals = weights.map((x) => x.kg).concat([targetKg]);
    const minV = Math.floor(Math.min(...vals) - 1);
    const maxV = Math.ceil(Math.max(...vals) + 1);
    const span = Math.max(1, maxV - minV);

    const xAt = (i) =>
      weights.length === 1
        ? (padL + w - padR) / 2
        : padL + (i / (weights.length - 1)) * (w - padL - padR);
    const yAt = (v) => padT + ((maxV - v) / span) * (h - padT - padB);

    const targetY = yAt(targetKg);
    const pts = weights.map((pt, i) => `${xAt(i).toFixed(1)},${yAt(pt.kg).toFixed(1)}`).join(' ');

    const labelStep = weights.length > 7 ? Math.ceil(weights.length / 6) : 1;
    const dots = weights
      .map((pt, i) => {
        const cx = xAt(i).toFixed(1);
        const cy = yAt(pt.kg).toFixed(1);
        const label = pt.date.slice(5);
        const isSel = i === selectedIdx;
        const showAxisLabel = i === 0 || i === weights.length - 1 || i % labelStep === 0;
        return `
          <g class="chart-point-group" data-weight-idx="${i}" tabindex="0" role="button" aria-label="${pt.date}: ${pt.kg} kg">
            <circle cx="${cx}" cy="${cy}" r="12" fill="transparent" class="chart-dot-hit"></circle>
            <circle cx="${cx}" cy="${cy}" r="${isSel ? 5.5 : 4}" class="chart-dot${isSel ? ' is-selected' : ''}"></circle>
            ${showAxisLabel ? `<text x="${cx}" y="${h - 6}" text-anchor="middle" class="chart-axis-text">${label}</text>` : ''}
          </g>
        `;
      })
      .join('');

    return `
      <div class="weight-chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="Body weight trend toward ${targetKg} kg">
          <line x1="${padL}" y1="${targetY.toFixed(1)}" x2="${w - padR}" y2="${targetY.toFixed(1)}" class="chart-target-line" />
          <text x="${padL + 2}" y="${(targetY - 5).toFixed(1)}" text-anchor="start" class="chart-target-text">Goal ${targetKg} kg</text>
          <text x="4" y="${padT + 4}" class="chart-axis-text">${maxV} kg</text>
          <text x="4" y="${h - padB}" class="chart-axis-text">${minV} kg</text>
          <polyline fill="none" points="${pts}" class="chart-line" />
          ${dots}
        </svg>
        <div class="chart-tooltip hidden" id="weight-chart-tooltip"></div>
      </div>
    `;
  }

  function renderIncomeExpenseChartSvg(months, selectedIdx = -1) {
    if (!months || months.length === 0) return '<p class="muted-text">No transaction data yet.</p>';
    const w = 320;
    const h = 158;
    const padL = 12;
    const padR = 12;
    const padT = 18;
    const padB = 26;
    const maxV = Math.max(1, ...months.flatMap((m) => [m.income, m.expenses]));
    const slotW = (w - padL - padR) / months.length;
    const barW = Math.min(18, slotW * 0.34);

    const bars = months
      .map((m, i) => {
        const cx = padL + i * slotW + slotW / 2;
        const incH = (m.income / maxV) * (h - padT - padB);
        const expH = (m.expenses / maxV) * (h - padT - padB);
        const incY = h - padB - incH;
        const expY = h - padB - expH;
        const isSel = i === selectedIdx;
        return `
          <g class="chart-bar-group${isSel ? ' is-selected' : ''}" data-ie-idx="${i}" tabindex="0" role="button" aria-label="${m.month}: Income ₹${m.income}, Expenses ₹${m.expenses}">
            <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${h - padT - padB}" fill="transparent"></rect>
            <rect x="${(cx - barW - 1.5).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="3" class="bar-income"></rect>
            <rect x="${(cx + 1.5).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="3" class="bar-expense"></rect>
            <text x="${cx.toFixed(1)}" y="${h - 7}" text-anchor="middle" class="chart-axis-text">${m.month}</text>
          </g>
        `;
      })
      .join('');

    return `
      <div class="weight-chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="Income vs Expenses">
          ${bars}
        </svg>
        <div class="chart-tooltip hidden" id="ie-chart-tooltip"></div>
      </div>
    `;
  }

  function renderNetSavingsChartSvg(months, selectedIdx = -1) {
    if (!months || months.length === 0) return '<p class="muted-text">No savings data yet.</p>';
    const w = 320;
    const h = 144;
    const padL = 12;
    const padR = 12;
    const padT = 18;
    const padB = 26;
    const nets = months.map((m) => Math.max(0, m.income - m.expenses));
    const maxV = Math.max(1, ...nets);
    const slotW = (w - padL - padR) / months.length;
    const barW = Math.min(22, slotW * 0.56);

    const bars = months
      .map((m, i) => {
        const net = Math.max(0, m.income - m.expenses);
        const pct = m.income > 0 ? Math.round(((m.income - m.expenses) / m.income) * 100) : 0;
        const cx = padL + i * slotW + slotW / 2;
        const bh = (net / maxV) * (h - padT - padB);
        const by = h - padB - bh;
        const isSel = i === selectedIdx;
        return `
          <g class="chart-bar-group${isSel ? ' is-selected' : ''}" data-sav-idx="${i}" tabindex="0" role="button" aria-label="${m.month}: Net savings ₹${m.income - m.expenses} (${pct}%)">
            <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${h - padT - padB}" fill="transparent"></rect>
            <rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" class="bar-savings"></rect>
            <text x="${cx.toFixed(1)}" y="${h - 7}" text-anchor="middle" class="chart-axis-text">${m.month}</text>
          </g>
        `;
      })
      .join('');

    return `
      <div class="weight-chart-wrap">
        <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="Net Savings by Month">
          ${bars}
        </svg>
        <div class="chart-tooltip hidden" id="sav-chart-tooltip"></div>
      </div>
    `;
  }

  window.PlannerCharts = {
    renderGoalCircleSvg,
    renderWeightChartSvg,
    renderIncomeExpenseChartSvg,
    renderNetSavingsChartSvg
  };
})();
