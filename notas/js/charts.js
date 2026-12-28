/**
 * UniNotas — Crisp Zero-Dependency Inline SVG Charts
 */
(function (global) {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Subject grades vertical bar chart with 4.0 (compensation) & 5.0 (pass) threshold lines.
   */
  function renderSubjectsBarChart(evalData, settings) {
    const items = [];
    for (let i = 0; i < evalData.quarters.length; i++) {
      const qr = evalData.quarters[i];
      for (let j = 0; j < qr.subjects.length; j++) {
        items.push(qr.subjects[j]);
      }
    }

    if (items.length === 0) {
      return '<div class="empty-state">Añade asignaturas para ver la gráfica de notas.</div>';
    }

    const passG = settings.passGrade || 5;
    const compG = settings.compMinGrade || 4;
    const barW = 34;
    const gap = 16;
    const padL = 36;
    const padR = 16;
    const padT = 22;
    const padB = 56;
    const plotH = 168;
    const plotW = Math.max(460, items.length * (barW + gap) + gap);
    const totalW = padL + plotW + padR;
    const totalH = padT + plotH + padB;

    function yOf(val) {
      const clamped = Math.max(0, Math.min(10, val));
      return padT + plotH - (clamped / 10) * plotH;
    }

    let svg = '<svg viewBox="0 0 ' + totalW + ' ' + totalH + '" role="img" aria-label="Notas por asignatura">';

    // Horizontal grid lines
    const ticks = [0, 2, 4, 5, 6, 8, 10];
    for (let t = 0; t < ticks.length; t++) {
      const v = ticks[t];
      const y = yOf(v);
      const isPass = v === passG;
      const isComp = v === compG;
      const stroke = isPass ? 'var(--success)' : (isComp ? 'var(--comp)' : 'var(--border-subtle)');
      const dash = (isPass || isComp) ? 'stroke-dasharray="5,4"' : '';
      const sw = (isPass || isComp) ? '1.5' : '1';
      svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (padL + plotW) + '" y2="' + y.toFixed(1) + '" stroke="' + stroke + '" stroke-width="' + sw + '" ' + dash + ' />';
      svg += '<text x="' + (padL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" font-family="var(--font-mono)" fill="' + (isPass ? 'var(--success)' : (isComp ? 'var(--comp)' : 'var(--text-muted)')) + '">' + v + '</text>';
    }

    // Bars
    const step = plotW / items.length;
    const actualBarW = Math.min(barW, Math.max(18, step - 10));

    for (let i = 0; i < items.length; i++) {
      const sr = items[i];
      const cx = padL + i * step + step / 2;
      const x = cx - actualBarW / 2;
      const y = yOf(sr.grade);
      const h = Math.max(2, padT + plotH - y);

      let fill = '#ef4444';
      if (sr.status === 'passed') fill = '#10b981';
      else if (sr.status === 'compensated') fill = '#8b5cf6';
      else if (sr.status === 'pending') fill = '#f59e0b';

      const shortName = sr.subject.name.length > 9 ? sr.subject.name.slice(0, 8) + '…' : sr.subject.name;

      svg += '<g>';
      svg += '<title>' + esc(sr.quarterName + ' · ' + sr.subject.name + ': ' + sr.grade.toFixed(2)) + '</title>';
      svg += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + actualBarW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="5" fill="' + fill + '" opacity="0.88" />';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (y - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--text-primary)">' + sr.grade.toFixed(1) + '</text>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT + plotH + 14) + '" text-anchor="middle" font-size="9.5" fill="var(--text-secondary)">' + esc(shortName) + '</text>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (padT + plotH + 27) + '" text-anchor="middle" font-size="8.5" font-family="var(--font-mono)" fill="var(--text-muted)">' + esc(sr.quarterName) + '</text>';
      svg += '</g>';
    }

    svg += '</svg>';
    return svg;
  }

  /**
   * Degree credits Donut chart (Approved Subjects + Extra Credits + In Progress + Remaining).
   */
  function renderCreditsDonut(evalData) {
    const total = evalData.totalDegreeCredits || 240;
    const subjApp = evalData.totalSubjectApprovedCredits;
    const extra = evalData.extraCreditsSum;
    const remaining = Math.max(0, total - evalData.totalApprovedCredits);

    const r = 56;
    const cx = 74;
    const cy = 74;
    const circ = 2 * Math.PI * r;

    const pSubj = Math.min(1, subjApp / total);
    const pExtra = Math.min(1 - pSubj, extra / total);

    const lenSubj = pSubj * circ;
    const lenExtra = pExtra * circ;

    const pctLabel = (evalData.degreeProgress * 100).toFixed(1) + '%';

    const svg =
      '<svg width="148" height="148" viewBox="0 0 148 148" style="width:148px;height:148px;flex-shrink:0;">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--bg-badge-neutral)" stroke-width="15" />' +
      (lenSubj > 0 ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--accent)" stroke-width="15" stroke-linecap="round" stroke-dasharray="' + lenSubj.toFixed(2) + ' ' + circ.toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />' : '') +
      (lenExtra > 0 ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--bonus)" stroke-width="15" stroke-dasharray="' + lenExtra.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="' + (-lenSubj).toFixed(2) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')" />' : '') +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-family="var(--font-mono)" font-size="18" font-weight="800" fill="var(--text-primary)">' + pctLabel + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 15) + '" text-anchor="middle" font-size="10" fill="var(--text-muted)">' + evalData.totalApprovedCredits.toFixed(1) + ' / ' + total + '</text>' +
      '</svg>';

    return (
      '<div class="donut-layout">' +
        svg +
        '<div class="donut-legend">' +
          '<div class="legend-row"><span class="legend-left"><span class="legend-dot" style="background:var(--accent)"></span>Asignaturas aprobadas</span><strong class="num">' + subjApp.toFixed(1) + ' cr</strong></div>' +
          '<div class="legend-row"><span class="legend-left"><span class="legend-dot" style="background:var(--bonus)"></span>Créditos extra</span><strong class="num">' + extra.toFixed(1) + ' cr</strong></div>' +
          '<div class="legend-row"><span class="legend-left"><span class="legend-dot" style="background:var(--bg-badge-neutral);border:1px solid var(--border-default)"></span>Restantes para graduar</span><strong class="num">' + remaining.toFixed(1) + ' cr</strong></div>' +
        '</div>' +
      '</div>'
    );
  }

  /**
   * Quarter GPA evolution mini-chart.
   */
  function renderQuarterEvolutionChart(evalData) {
    const qrs = evalData.quarters;
    if (!qrs.length) return '';

    const w = 360;
    const h = 150;
    const padL = 32;
    const padR = 20;
    const padT = 22;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    function yOf(v) {
      return padT + plotH - (Math.max(0, Math.min(10, v)) / 10) * plotH;
    }

    const pts = qrs.map(function (qr, i) {
      const x = qrs.length === 1 ? padL + plotW / 2 : padL + (i / (qrs.length - 1)) * plotW;
      return { x: x, y: yOf(qr.gpa), qr: qr };
    });

    let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Evolución de media por cuatrimestre">';
    [0, 5, 10].forEach(function (v) {
      const y = yOf(v);
      svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="' + (v === 5 ? 'var(--success)' : 'var(--border-subtle)') + '" stroke-dasharray="' + (v === 5 ? '4,3' : '') + '" />';
      svg += '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="9.5" font-family="var(--font-mono)" fill="var(--text-muted)">' + v + '</text>';
    });

    if (pts.length > 1) {
      const poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      const area = pts[0].x.toFixed(1) + ',' + (padT + plotH) + ' ' + poly + ' ' + pts[pts.length - 1].x.toFixed(1) + ',' + (padT + plotH);
      svg += '<polygon points="' + area + '" fill="var(--accent)" opacity="0.12" />';
      svg += '<polyline points="' + poly + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />';
    }

    pts.forEach(function (p) {
      svg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4.5" fill="var(--bg-surface)" stroke="var(--accent)" stroke-width="2.5" />';
      svg += '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 9).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="var(--text-primary)">' + p.qr.gpa.toFixed(2) + '</text>';
      svg += '<text x="' + p.x.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="10" font-weight="600" fill="var(--text-secondary)">' + esc(p.qr.quarter.name) + '</text>';
    });

    svg += '</svg>';
    return svg;
  }

  global.UniCharts = {
    renderSubjectsBarChart: renderSubjectsBarChart,
    renderCreditsDonut: renderCreditsDonut,
    renderQuarterEvolutionChart: renderQuarterEvolutionChart
  };
})(window);
