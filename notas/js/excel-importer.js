/**
 * UniNotas — Resilient Excel (.xlsx / .xls / .ods) Importer
 *
 * Designed to import both Oriol's original `Notas_UNI.xlsx` template and heavily
 * modified classmate spreadsheets (shifted columns/rows, missing Global or Q sheets,
 * extra quarters Q4..Q8, renamed headers, broken Excel formulas like Err:539/#REF!,
 * missing grades/weights, decimal commas, hardcoded values, etc.) without ever crashing.
 */
(function (global) {
  'use strict';

  var XLSX_CDN_URLS = [
    'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
  ];

  var xlsxLoadPromise = null;

  var MAX_EXCEL_FILE_BYTES = 10 * 1024 * 1024; // 10 MB DoS / zip-bomb guard

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.referrerPolicy = 'no-referrer';
      s.onload = function () {
        if (global.XLSX) resolve(global.XLSX);
        else reject(new Error('XLSX no se inicializó desde ' + url));
      };
      s.onerror = function () {
        s.remove();
        reject(new Error('No se pudo cargar ' + url));
      };
      document.head.appendChild(s);
    });
  }

  function ensureXlsxLoaded() {
    if (global.XLSX) return Promise.resolve(global.XLSX);
    if (xlsxLoadPromise) return xlsxLoadPromise;

    xlsxLoadPromise = (async function () {
      var lastErr = null;
      for (var i = 0; i < XLSX_CDN_URLS.length; i++) {
        try {
          var lib = await loadScript(XLSX_CDN_URLS[i]);
          if (lib) return lib;
        } catch (err) {
          lastErr = err;
        }
      }
      xlsxLoadPromise = null;
      throw lastErr || new Error('No se pudo cargar la librería de lectura de Excel. Comprueba tu conexión a internet.');
    })();

    return xlsxLoadPromise;
  }

  // =========================================================================
  // Low-level Safe Helpers
  // =========================================================================

  var idCounter = 0;
  function makeId(prefix) {
    idCounter += 1;
    return (prefix || 'imp') + '_' + Date.now().toString(36) + '_' + idCounter.toString(36) + '_' + Math.random().toString(36).slice(2, 5);
  }

  function normText(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isErrorValue(raw) {
    if (raw == null) return false;
    var s = String(raw).trim();
    if (!s) return false;
    return /^#(REF|DIV\/0|VALUE|NAME|N\/A|NUM|NULL|GETTING_DATA)!?\??$/i.test(s) || /^Err:\d+$/i.test(s);
  }

  function isErrorCell(cell) {
    if (!cell) return false;
    if (cell.t === 'e') return true;
    if (typeof cell.v === 'string' && isErrorValue(cell.v)) return true;
    if (typeof cell.w === 'string' && isErrorValue(cell.w)) return true;
    return false;
  }

  function cleanStr(val) {
    if (val == null) return '';
    var s = String(val).replace(/\s+/g, ' ').trim();
    if (isErrorValue(s)) return '';
    return s;
  }

  function parseNum(val) {
    if (typeof val === 'number') return isFinite(val) ? val : null;
    if (val == null || typeof val === 'boolean') return null;
    var s = String(val).trim();
    if (!s || isErrorValue(s)) return null;
    // Strip trailing % or spaces, support decimal comma
    var cleaned = s.replace(/%/g, '').replace(/\s+/g, '').replace(',', '.');
    if (!/^[-+]?\d*\.?\d+$/.test(cleaned)) return null;
    var n = Number(cleaned);
    return isFinite(n) ? n : null;
  }

  function parseBool(val) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val === 1;
    var n = normText(val);
    return n === 'true' || n === 'si' || n === 'yes' || n === 'verdadero' || n === 'cert' || n === '1' || n === 'x';
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function colToIndex(colStr) {
    var s = String(colStr || '').toUpperCase();
    var idx = 0;
    for (var i = 0; i < s.length; i++) {
      idx = idx * 26 + (s.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  function indexToCol(idx) {
    var n = idx + 1;
    var out = '';
    while (n > 0) {
      var rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function addrToRC(addr) {
    var m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(String(addr || '').trim());
    if (!m) return null;
    return { r: parseInt(m[2], 10) - 1, c: colToIndex(m[1]) };
  }

  function rcToAddr(r, c) {
    return indexToCol(c) + String(r + 1);
  }

  function getSheetRange(ws) {
    if (!ws || !ws['!ref']) return { s: { r: 0, c: 0 }, e: { r: -1, c: -1 } };
    var parts = String(ws['!ref']).split(':');
    var start = addrToRC(parts[0]) || { r: 0, c: 0 };
    var end = addrToRC(parts[1] || parts[0]) || start;
    return {
      s: { r: Math.min(start.r, end.r), c: Math.min(start.c, end.c) },
      e: { r: Math.max(start.r, end.r), c: Math.max(start.c, end.c) }
    };
  }

  function buildMergeLookup(ws) {
    var map = {};
    var merges = (ws && ws['!merges']) || [];
    for (var i = 0; i < merges.length; i++) {
      var m = merges[i];
      if (!m || !m.s || !m.e) continue;
      for (var r = m.s.r; r <= m.e.r; r++) {
        for (var c = m.s.c; c <= m.e.c; c++) {
          map[r + ',' + c] = { s: m.s, e: m.e };
        }
      }
    }
    return map;
  }

  function getCellRaw(ws, r, c) {
    if (!ws || r < 0 || c < 0) return null;
    return ws[rcToAddr(r, c)] || null;
  }

  function getCell(ws, merges, r, c, followMerge) {
    var raw = getCellRaw(ws, r, c);
    if (raw || !followMerge) return raw;
    var m = merges && merges[r + ',' + c];
    if (m) return getCellRaw(ws, m.s.r, m.s.c);
    return null;
  }

  function isPercentCell(cell) {
    if (!cell) return false;
    var fmt = String(cell.z || '');
    if (fmt.indexOf('%') !== -1) return true;
    var w = String(cell.w || '');
    if (w.indexOf('%') !== -1) return true;
    if (typeof cell.v === 'string' && cell.v.indexOf('%') !== -1) return true;
    return false;
  }

  function parseWeightCell(cell) {
    if (!cell || isErrorCell(cell)) return null;
    var n = parseNum(cell.v);
    if (n == null) n = parseNum(cell.w);
    if (n == null || n < 0) return null;
    if (isPercentCell(cell)) {
      // SheetJS stores 35% as cell.v = 0.35 with z = '0.00%' (or string '35%')
      if (typeof cell.v === 'string' && cell.v.indexOf('%') !== -1) {
        return round2(clamp(n, 0, 100));
      }
      return round2(clamp(n <= 1.0001 ? n * 100 : n, 0, 100));
    }
    if (n > 0 && n <= 1.0001) return round2(n * 100);
    if (n > 1 && n <= 100) return round2(n);
    return null;
  }

  function parseScoreCell(cell) {
    if (!cell || isErrorCell(cell)) return null;
    // Do not confuse percentage cells with scores
    if (isPercentCell(cell)) return null;
    var n = parseNum(cell.v);
    if (n == null) return null;
    if (n < 0 || n > 10.5) return null;
    return round2(clamp(n, 0, 10));
  }

  function extractCellHexColor(cell) {
    try {
      var fg = cell && cell.s && (cell.s.fgColor || (cell.s.fill && cell.s.fill.fgColor));
      var rgb = fg && fg.rgb ? String(fg.rgb).replace(/^FF/i, '') : null;
      if (!rgb || rgb.length !== 6) return null;
      var up = rgb.toUpperCase();
      if (up === 'FFFFFF' || up === '000000') return null;
      // Map common Google Sheets pastel highlights to UniNotas palette
      var r = parseInt(up.slice(0, 2), 16);
      var g = parseInt(up.slice(2, 4), 16);
      var b = parseInt(up.slice(4, 6), 16);
      if (r > 200 && g < 180 && b < 180) return '#ef4444'; // red/pink -> Difícil
      if (r > 215 && g > 175 && b < 140) return '#f59e0b'; // orange/amber -> Media
      if (g > 200 && r > 190 && b < 195) return '#84cc16'; // yellow-green -> Asequible
      if (g > 195 && b > 170 && r < 200) return '#10b981'; // mint green -> Fácil
      if (b > 200 && r < 180) return '#3b82f6';            // blue
      if (r > 170 && b > 200 && g < 185) return '#8b5cf6'; // purple
      return '#' + up.toLowerCase();
    } catch (e) {
      return null;
    }
  }

  function extractQuarterOrderNum(name) {
    var s = normText(name);
    var m = /\bq\s*(\d+)\b/.exec(s) || /(?:cuatri|quadri|trim|sem|curso|curs|q)[^\d]*(\d+)/.exec(s) || /^(\d+)/.exec(s);
    return m ? parseInt(m[1], 10) : 999;
  }

  function isLikelyGlobalSheet(name, ws) {
    var n = normText(name);
    if (/^(global|resumen|resum|summary|general|expediente|expedient|overview)$/.test(n)) return true;
    if (n.indexOf('global') !== -1 || n.indexOf('resum') !== -1) return true;
    // Heuristic: look for a row containing both 'nota' and 'credit' in first 15 rows
    var rng = getSheetRange(ws);
    var maxR = Math.min(rng.e.r, 15);
    var maxC = Math.min(rng.e.c, 12);
    for (var r = rng.s.r; r <= maxR; r++) {
      var hasNota = false;
      var hasCred = false;
      for (var c = rng.s.c; c <= maxC; c++) {
        var cell = getCellRaw(ws, r, c);
        var txt = normText(cell && cell.v);
        if (txt === 'nota' || txt === 'notas' || txt === 'notes') hasNota = true;
        if (txt.indexOf('credit') !== -1 || txt === 'ects') hasCred = true;
      }
      if (hasNota && hasCred) return true;
    }
    return false;
  }

  // =========================================================================
  // Global Sheet Parser (Header-Driven & Column-Shift Resilient)
  // =========================================================================

  function parseCrossSheetRef(formula) {
    if (!formula || typeof formula !== 'string') return null;
    var f = formula.trim().replace(/^=/, '');
    // Matches ='Q1'!E1, =Q2!F5, ='1r Q'!$F$10
    var m = /^(?:'([^']+)'|([A-Za-z0-9_.\- ]+))!\$?([A-Z]{1,3})\$?(\d+)/i.exec(f);
    if (!m) return null;
    var sheetName = (m[1] || m[2] || '').trim();
    var rc = addrToRC(m[3] + m[4]);
    if (!sheetName || !rc) return null;
    return { sheetName: sheetName, row: rc.r, col: rc.c };
  }

  function parseGlobalSheet(ws, allSheetNames, warnings) {
    var rng = getSheetRange(ws);
    var merges = buildMergeLookup(ws);
    var maxR = Math.min(rng.e.r, 250);
    var maxC = Math.min(rng.e.c, 30);

    var result = {
      quarters: [],      // [{ name, subjects: [{ name, grade, compensated, credits, enrollments, sheetRef }] }]
      extraCredits: [],  // [{ id, name, credits }]
      totalCredits: null,
      includeLastQuarterInGPA: null
    };

    var sheetNameNormSet = {};
    allSheetNames.forEach(function (sn) { sheetNameNormSet[normText(sn)] = sn; });

    // 1. Scan for quarter table headers anywhere in the sheet
    var headerRows = [];
    for (var r = rng.s.r; r <= maxR; r++) {
      var cols = { nameCol: -1, gradeCol: -1, compCol: -1, creditsCol: -1, enrollCol: -1 };
      var quarterTitle = null;
      var scoreMatches = 0;

      for (var c = rng.s.c; c <= maxC; c++) {
        var cell = getCellRaw(ws, r, c);
        if (!cell) continue;
        var rawTxt = cleanStr(cell.v);
        var txt = normText(rawTxt);
        if (!txt) continue;

        if (cols.gradeCol === -1 && (txt === 'nota' || txt === 'notas' || txt === 'notes' || txt === 'grade' || txt === 'mitja')) {
          cols.gradeCol = c;
          scoreMatches++;
        } else if (cols.compCol === -1 && (txt.indexOf('compens') !== -1 || txt === 'comp' || txt === 'comp.')) {
          cols.compCol = c;
          scoreMatches++;
        } else if (cols.creditsCol === -1 && (txt === 'creditos' || txt === 'credits' || txt === 'ects' || txt === 'cr' || txt === 'cr.' || (txt.indexOf('credit') !== -1 && txt.indexOf('aprov') === -1 && txt.indexOf('aprob') === -1 && txt.indexOf('extra') === -1))) {
          cols.creditsCol = c;
          scoreMatches++;
        } else if (cols.enrollCol === -1 && (txt === 'm' || txt === 'mat' || txt.indexOf('matric') !== -1)) {
          cols.enrollCol = c;
          scoreMatches++;
        } else if (cols.nameCol === -1 && (/^q\s*\d+$/i.test(txt) || /^(cuatri|quadri|trim|sem)[a-z]*\s*\d+$/i.test(txt) || sheetNameNormSet[txt] || txt === 'asignatura' || txt === 'assignatura' || txt === 'materia')) {
          cols.nameCol = c;
          quarterTitle = sheetNameNormSet[txt] || rawTxt;
        }
      }

      if (scoreMatches >= 2 && (cols.gradeCol !== -1 || cols.creditsCol !== -1)) {
        // Fallback nameCol if quarter name wasn't recognized as Q\d+
        if (cols.nameCol === -1) {
          var firstMetricCol = cols.gradeCol !== -1 ? cols.gradeCol : cols.creditsCol;
          for (var lc = firstMetricCol - 1; lc >= rng.s.c; lc--) {
            var lcCell = getCellRaw(ws, r, lc);
            var lcTxt = cleanStr(lcCell && lcCell.v);
            if (lcTxt) {
              cols.nameCol = lc;
              quarterTitle = lcTxt;
              break;
            }
          }
        }
        if (cols.nameCol !== -1) {
          if (!quarterTitle || normText(quarterTitle) === 'asignatura' || normText(quarterTitle) === 'assignatura') {
            quarterTitle = 'Q' + (headerRows.length + 1);
          }
          headerRows.push({ row: r, name: quarterTitle, cols: cols });
        }
      }
    }

    // 2. Read subject rows beneath each detected quarter header
    for (var hi = 0; hi < headerRows.length; hi++) {
      var hdr = headerRows[hi];
      var nextHdrRow = (hi + 1 < headerRows.length && headerRows[hi + 1].cols.nameCol === hdr.cols.nameCol)
        ? headerRows[hi + 1].row
        : (maxR + 1);

      var qEntry = { name: hdr.name, subjects: [] };
      var blankStreak = 0;

      for (var sr = hdr.row + 1; sr < nextHdrRow; sr++) {
        var nameCell = getCellRaw(ws, sr, hdr.cols.nameCol);
        var subName = cleanStr(nameCell && nameCell.v);
        var subNorm = normText(subName);

        if (!subName) {
          blankStreak++;
          if (blankStreak >= 2) break;
          continue;
        }
        blankStreak = 0;

        if (subNorm.indexOf('resumen') === 0 || subNorm.indexOf('resum') === 0 || subNorm === 'total' || subNorm.indexOf('media ') === 0 || subNorm.indexOf('mitja ') === 0) {
          break;
        }

        var gradeCell = hdr.cols.gradeCol !== -1 ? getCellRaw(ws, sr, hdr.cols.gradeCol) : null;
        var compCell = hdr.cols.compCol !== -1 ? getCellRaw(ws, sr, hdr.cols.compCol) : null;
        var credCell = hdr.cols.creditsCol !== -1 ? getCellRaw(ws, sr, hdr.cols.creditsCol) : null;
        var enrCell = hdr.cols.enrollCol !== -1 ? getCellRaw(ws, sr, hdr.cols.enrollCol) : null;

        var sheetRef = gradeCell && gradeCell.f ? parseCrossSheetRef(gradeCell.f) : null;
        var fallbackGrade = parseScoreCell(gradeCell);
        var credits = credCell ? parseNum(credCell.v) : null;
        if (credits == null || credits <= 0 || credits > 60) credits = 6;
        var enrollments = enrCell ? parseNum(enrCell.v) : null;
        enrollments = (enrollments != null && enrollments >= 1 && enrollments <= 10) ? Math.round(enrollments) : 1;
        var compensated = compCell ? parseBool(compCell.v) : false;

        qEntry.subjects.push({
          name: subName,
          credits: round2(credits),
          enrollments: enrollments,
          compensated: compensated,
          fallbackGrade: fallbackGrade,
          sheetRef: sheetRef
        });
      }

      if (qEntry.subjects.length > 0) {
        result.quarters.push(qEntry);
      }
    }

    // 3. Scan for Extra Credits, Total Degree Credits, and "Inclou ultim Q" anywhere in Global
    for (var r2 = rng.s.r; r2 <= maxR; r2++) {
      for (var c2 = rng.s.c; c2 <= maxC; c2++) {
        var cObj = getCellRaw(ws, r2, c2);
        if (!cObj) continue;
        var t = normText(cObj.v);
        if (!t) continue;

        // Extra credits block (e.g. I2 = "Creditos Extra")
        if (/^creditos?\s*extra$|^credits?\s*extra$|^cr\.?\s*extra$/.test(t)) {
          var mergeBox = merges[r2 + ',' + c2];
          var blockEndCol = mergeBox ? mergeBox.e.c : (c2 + 2);
          for (var er = r2 + 1; er <= Math.min(maxR, r2 + 15); er++) {
            var ecNameCell = getCellRaw(ws, er, c2);
            var ecName = cleanStr(ecNameCell && ecNameCell.v);
            if (!ecName) break;
            var ecNorm = normText(ecName);
            if (ecNorm.indexOf('mitja') === 0 || ecNorm.indexOf('media') === 0 || ecNorm.indexOf('total') === 0) break;
            var ecVal = null;
            for (var vc = c2 + 1; vc <= Math.min(maxC, blockEndCol + 2); vc++) {
              var vCell = getCellRaw(ws, er, vc);
              var vn = parseNum(vCell && vCell.v);
              if (vn != null && vn > 0 && vn <= 40) {
                ecVal = vn;
                break;
              }
            }
            if (ecVal != null) {
              result.extraCredits.push({ id: makeId('ec'), name: ecName, credits: round2(ecVal) });
            }
          }
        }

        // Total degree credits (e.g. M8 = "Creditos Aprovados", P8 = 240)
        if (result.totalCredits == null && (t.indexOf('creditos aprov') !== -1 || t.indexOf('creditos aprob') !== -1 || t.indexOf('credits aprov') !== -1 || t.indexOf('total credit') !== -1)) {
          for (var tc = c2 + 1; tc <= Math.min(maxC, c2 + 5); tc++) {
            var tcCell = getCellRaw(ws, r2, tc);
            var tv = parseNum(tcCell && tcCell.v);
            if (tv != null && tv >= 60 && tv <= 400 && Math.abs(tv - Math.round(tv)) < 1e-6) {
              result.totalCredits = Math.round(tv);
              break;
            }
          }
        }

        // Include last quarter toggle (e.g. L12 = "Inclou ultim Q", L13 = FALSE)
        if (result.includeLastQuarterInGPA == null && t.indexOf('ultim') !== -1 && (t.indexOf('inclou') !== -1 || t.indexOf('incluir') !== -1)) {
          var below = getCellRaw(ws, r2 + 1, c2);
          var right = getCellRaw(ws, r2, c2 + 1);
          if (below && (typeof below.v === 'boolean' || /^(true|false|si|no)$/i.test(normText(below.v)))) {
            result.includeLastQuarterInGPA = parseBool(below.v);
          } else if (right && (typeof right.v === 'boolean' || /^(true|false|si|no)$/i.test(normText(right.v)))) {
            result.includeLastQuarterInGPA = parseBool(right.v);
          }
        }
      }
    }

    return result;
  }

  // =========================================================================
  // Formula-Aware Subnote & Recovery Resolver (Quarter Sheets)
  // =========================================================================

  function unwrapFormula(formula) {
    if (!formula) return '';
    var raw = String(formula);
    // Guard against ReDoS on pathologically long crafted formulas
    if (raw.length > 1500) return '';
    var f = raw.trim().replace(/^=/, '').trim();
    // Strip Google Sheets __xludf.dummyfunction("...") wrapper if present
    var dummy = /^IFERROR\s*\(\s*__xludf\.dummyfunction\s*\(\s*"([\s\S]*?)"\s*\)\s*,[\s\S]*\)$/i.exec(f);
    if (dummy) {
      f = dummy[1].replace(/""/g, '"').trim();
    }
    // Unwrap simple IF(cond="", "", expr) or IF(cond<>"", expr, "")
    var ifEmpty1 = /^(?:IF|SI)\s*\(\s*[^,;(]+=\s*""\s*[,;]\s*""\s*[,;]\s*([\s\S]+)\)$/i.exec(f);
    if (ifEmpty1) return ifEmpty1[1].trim();
    var ifEmpty2 = /^(?:IF|SI)\s*\(\s*[^,;(]+<>\s*""\s*[,;]\s*([\s\S]+)\s*[,;]\s*""\s*\)$/i.exec(f);
    if (ifEmpty2) return ifEmpty2[1].trim();
    return f;
  }

  function expandRange(rangeStr) {
    var parts = String(rangeStr || '').split(':');
    var a = addrToRC(parts[0]);
    if (!a) return [];
    var b = parts[1] ? addrToRC(parts[1]) : a;
    if (!b) return [a];
    var out = [];
    var r0 = Math.min(a.r, b.r);
    var r1 = Math.max(a.r, b.r);
    var c0 = Math.min(a.c, b.c);
    var c1 = Math.max(a.c, b.c);
    // Hard cap to avoid pathological whole-column ranges like A:A
    if ((r1 - r0 + 1) * (c1 - c0 + 1) > 120) return [];
    for (var c = c0; c <= c1; c++) {
      for (var r = r0; r <= r1; r++) {
        out.push({ r: r, c: c });
      }
    }
    return out;
  }

  function findLabelNear(ws, merges, r, c, minCol) {
    var floor = minCol != null ? minCol : 0;
    for (var dc = 1; dc <= 3; dc++) {
      var lc = c - dc;
      if (lc < floor) break;
      var cell = getCell(ws, merges, r, lc, true);
      if (!cell || isErrorCell(cell)) continue;
      if (typeof cell.v === 'string') {
        var txt = cleanStr(cell.v);
        if (txt && parseNum(txt) == null) return txt;
      }
    }
    return null;
  }

  function resolveWeightedPair(ws, merges, rcA, rcB, visited, depth, warnings) {
    var cellA = getCell(ws, merges, rcA.r, rcA.c, true);
    var cellB = getCell(ws, merges, rcB.r, rcB.c, true);

    var aIsPct = isPercentCell(cellA);
    var bIsPct = isPercentCell(cellB);
    var aW = parseWeightCell(cellA);
    var bW = parseWeightCell(cellB);

    var wRC, sRC;
    if (aIsPct && !bIsPct) {
      wRC = rcA; sRC = rcB;
    } else if (bIsPct && !aIsPct) {
      wRC = rcB; sRC = rcA;
    } else if (aW != null && (cellA && parseNum(cellA.v) <= 1.0001) && (!cellB || parseNum(cellB.v) == null || parseNum(cellB.v) > 1.0001)) {
      wRC = rcA; sRC = rcB;
    } else if (bW != null && (cellB && parseNum(cellB.v) <= 1.0001) && (!cellA || parseNum(cellA.v) == null || parseNum(cellA.v) > 1.0001)) {
      wRC = rcB; sRC = rcA;
    } else {
      // Fallback: left column is weight if <=100, else right
      wRC = rcA.c < rcB.c ? rcA : rcB;
      sRC = wRC === rcA ? rcB : rcA;
    }

    var wCell = getCell(ws, merges, wRC.r, wRC.c, true);
    var weight = parseWeightCell(wCell);
    if (weight == null) weight = 0;

    var leftMostCol = Math.min(wRC.c, sRC.c);
    var name = findLabelNear(ws, merges, sRC.r, leftMostCol, 0) || ('Parte ' + (sRC.r + 1));

    var resolved = resolveCellToNodeData(ws, merges, sRC.r, sRC.c, visited, depth + 1, warnings);

    return {
      id: makeId('n'),
      name: name,
      weight: weight,
      score: resolved.children.length > 0 ? null : resolved.score,
      isFinal: false,
      isBonus: false,
      isExpected: false,
      hasRecovery: resolved.hasRecovery,
      recoveryScore: resolved.recoveryScore,
      liftRule: null,
      calcMode: resolved.calcMode || 'weighted',
      averageEmptyAsZero: false,
      children: resolved.children,
      _sourceAddr: rcToAddr(sRC.r, sRC.c),
      _liftFormula: resolved.liftFormula || null
    };
  }

  function resolveCellToNodeData(ws, merges, r, c, visited, depth, warnings) {
    var base = {
      score: null,
      calcMode: 'weighted',
      children: [],
      hasRecovery: false,
      recoveryScore: null,
      liftFormula: null
    };
    if (depth > 5) return base;

    var key = r + ',' + c;
    if (visited[key]) return base;

    var cell = getCell(ws, merges, r, c, true);
    if (!cell) return base;

    var rawFormula = cell.f ? String(cell.f).trim() : '';
    if (!rawFormula) {
      base.score = parseScoreCell(cell);
      return base;
    }

    var nextVisited = Object.assign({}, visited);
    nextVisited[key] = true;

    var expr = unwrapFormula(rawFormula);

    // Case 1: Simple cell redirect, e.g. =M10, =O5, =R19
    var singleRef = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(expr);
    if (singleRef) {
      var target = addrToRC(singleRef[0]);
      if (target) {
        return resolveCellToNodeData(ws, merges, target.r, target.c, nextVisited, depth + 1, warnings);
      }
    }

    // Case 2: MAX(scoreCell, recuCell) -> recovery exam! (e.g. E7 = MAX(D7, R5))
    var maxMatch = /^MAX\s*\(\s*(\$?[A-Z]{1,3}\$?\d+)\s*[,;]\s*(\$?[A-Z]{1,3}\$?\d+)\s*\)$/i.exec(expr);
    if (maxMatch) {
      var aRC = addrToRC(maxMatch[1]);
      var bRC = addrToRC(maxMatch[2]);
      if (aRC && bRC) {
        var scoreA = parseScoreCell(getCell(ws, merges, aRC.r, aRC.c, true));
        var scoreB = parseScoreCell(getCell(ws, merges, bRC.r, bRC.c, true));
        base.score = scoreA;
        base.hasRecovery = true;
        base.recoveryScore = scoreB;
        return base;
      }
    }

    // Case 3: Lift rule IF(AND(src>=trig, cur<lift), lift, cur) (e.g. Expre M9 = IF(AND(R9>=5,L9<5),5,L9))
    var liftDirect = /^(?:IF|SI)\s*\(\s*(?:AND|Y)\s*\(\s*(\$?[A-Z]{1,3}\$?\d+)\s*>=\s*([\d.]+)\s*[,;]\s*(\$?[A-Z]{1,3}\$?\d+)\s*<\s*([\d.]+)\s*\)\s*[,;]\s*([\d.]+)\s*[,;]\s*(\$?[A-Z]{1,3}\$?\d+)\s*\)$/i.exec(expr);
    if (liftDirect) {
      var curRC = addrToRC(liftDirect[6]);
      if (curRC) {
        var innerLift = resolveCellToNodeData(ws, merges, curRC.r, curRC.c, nextVisited, depth + 1, warnings);
        innerLift.liftFormula = {
          sourceAddr: liftDirect[1].replace(/\$/g, '').toUpperCase(),
          triggerMin: parseFloat(liftDirect[2]) || 5,
          liftTo: parseFloat(liftDirect[5]) || 5
        };
        return innerLift;
      }
    }

    // Case 4: AVERAGE(...) / PROMEDIO(...) / MITJANA(...) — including {K5:K9;N5:N8} multi-range!
    var avgMatch = /^(?:AVERAGE|PROMEDIO|MITJANA)\s*\(([\s\S]+)\)$/i.exec(expr);
    if (avgMatch) {
      var inner = avgMatch[1].replace(/[{}]/g, '');
      var tokens = inner.split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean);
      var coords = [];
      for (var ti = 0; ti < tokens.length; ti++) {
        var expanded = expandRange(tokens[ti]);
        for (var ei = 0; ei < expanded.length; ei++) coords.push(expanded[ei]);
      }

      if (coords.length > 0) {
        var children = [];
        for (var ci = 0; ci < coords.length; ci++) {
          var pt = coords[ci];
          var ptCell = getCell(ws, merges, pt.r, pt.c, true);
          var ptLabel = findLabelNear(ws, merges, pt.r, pt.c, 0);
          var ptScore = parseScoreCell(ptCell);
          // Skip completely empty trailing slots that have neither label nor score (e.g. row 9 col N in Estadística)
          if (!ptLabel && ptScore == null && (!ptCell || !ptCell.f)) continue;
          var childResolved = (ptCell && ptCell.f)
            ? resolveCellToNodeData(ws, merges, pt.r, pt.c, nextVisited, depth + 1, warnings)
            : { score: ptScore, children: [], calcMode: 'weighted', hasRecovery: false, recoveryScore: null };
          children.push({
            id: makeId('n'),
            name: ptLabel || ('Item ' + (children.length + 1)),
            weight: 0,
            score: childResolved.children.length > 0 ? null : childResolved.score,
            isFinal: false,
            isBonus: false,
            isExpected: false,
            hasRecovery: childResolved.hasRecovery,
            recoveryScore: childResolved.recoveryScore,
            liftRule: null,
            calcMode: childResolved.calcMode || 'weighted',
            averageEmptyAsZero: false,
            children: childResolved.children,
            _sourceAddr: rcToAddr(pt.r, pt.c)
          });
        }
        if (children.length > 0) {
          base.calcMode = 'average';
          base.children = children;
          return base;
        }
      }
    }

    // Case 5: Weighted sum of cell*cell terms, e.g. L10*K10+L11*K11 or J1*K1+J2*K2+J3*K3
    var pairRegex = /(\$?[A-Z]{1,3}\$?\d+)\s*\*\s*(\$?[A-Z]{1,3}\$?\d+)/gi;
    var pairs = [];
    var pm;
    while ((pm = pairRegex.exec(expr)) !== null) {
      var p1 = addrToRC(pm[1]);
      var p2 = addrToRC(pm[2]);
      if (p1 && p2) pairs.push([p1, p2]);
    }
    if (pairs.length >= 2) {
      var wChildren = [];
      for (var pi = 0; pi < pairs.length; pi++) {
        wChildren.push(resolveWeightedPair(ws, merges, pairs[pi][0], pairs[pi][1], nextVisited, depth, warnings));
      }
      // Check if weights are in 0..1 vs 0..100 already handled by parseWeightCell
      base.calcMode = 'weighted';
      base.children = wChildren;
      return base;
    }

    // Case 5b: SUMPRODUCT(rangeA, rangeB) / SUMAPRODUCTO(rangeA; rangeB)
    var spMatch = /^(?:SUMPRODUCT|SUMAPRODUCTO)\s*\(\s*([^,;()]+)\s*[,;]\s*([^,;()]+)\s*\)$/i.exec(expr);
    if (spMatch) {
      var listA = expandRange(spMatch[1].trim());
      var listB = expandRange(spMatch[2].trim());
      if (listA.length >= 2 && listA.length === listB.length) {
        var spChildren = [];
        for (var spi = 0; spi < listA.length; spi++) {
          spChildren.push(resolveWeightedPair(ws, merges, listA[spi], listB[spi], nextVisited, depth, warnings));
        }
        base.calcMode = 'weighted';
        base.children = spChildren;
        return base;
      }
    }

    // Fallback: use cached numeric value from the formula cell if valid
    base.score = parseScoreCell(cell);
    return base;
  }

  // =========================================================================
  // Quarter Sheet Parser (Column-Shift & Layout Resilient)
  // =========================================================================

  function detectQuarterColumns(ws, merges, rng) {
    var maxR = Math.min(rng.e.r, 80);
    var maxC = Math.min(rng.e.c, 9);
    var colScores = {};

    for (var c = rng.s.c; c <= maxC; c++) {
      var pctCount = 0;
      var labeledPctCount = 0;
      for (var r = rng.s.r; r <= maxR; r++) {
        var cell = getCellRaw(ws, r, c);
        if (!cell || isErrorCell(cell)) continue;
        var w = parseWeightCell(cell);
        if (w != null && w > 0 && w <= 100 && (isPercentCell(cell) || (typeof cell.v === 'number' && cell.v > 0 && cell.v <= 1))) {
          pctCount++;
          if (c > rng.s.c) {
            var leftCell = getCell(ws, merges, r, c - 1, true);
            var leftTxt = cleanStr(leftCell && leftCell.v);
            if (leftTxt && parseNum(leftTxt) == null) labeledPctCount++;
          }
        }
      }
      colScores[c] = labeledPctCount * 3 + pctCount;
    }

    var bestWeightCol = -1;
    var bestScore = 0;
    for (var c2 = rng.s.c + 1; c2 <= maxC; c2++) {
      if (colScores[c2] > bestScore) {
        bestScore = colScores[c2];
        bestWeightCol = c2;
      }
    }

    if (bestWeightCol === -1 || bestScore < 2) {
      return null;
    }

    var evalNameCol = bestWeightCol - 1;
    var subjectCol = bestWeightCol - 2 >= rng.s.c ? bestWeightCol - 2 : -1;
    var scoreCol = bestWeightCol + 1;

    // Detect if scoreCol + 1 is an effective/recovery helper column (like col E in Q2/Q3)
    // vs the subject total column (like col E in Q1)
    var effScoreCol = -1;
    var totalCol = scoreCol + 1;

    // Check if scoreCol & scoreCol+1 are frequently horizontally merged (D1:E1 -> means E is helper, F is total)
    var horizMergeCount = 0;
    for (var r2 = rng.s.r; r2 <= Math.min(maxR, 30); r2++) {
      var m = merges[r2 + ',' + scoreCol];
      if (m && m.e.c >= scoreCol + 1 && m.s.r === m.e.r) horizMergeCount++;
    }
    if (horizMergeCount >= 2) {
      effScoreCol = scoreCol + 1;
      totalCol = scoreCol + 2;
    }

    return {
      subjectCol: subjectCol,
      evalNameCol: evalNameCol,
      weightCol: bestWeightCol,
      scoreCol: scoreCol,
      effScoreCol: effScoreCol,
      totalCol: totalCol
    };
  }

  function isStopSectionLabel(txt) {
    var n = normText(txt);
    return (
      n.indexOf('notes finals') === 0 ||
      n.indexOf('notas finales') === 0 ||
      n.indexOf('calculo finales') === 0 ||
      n.indexOf('calcul finals') === 0 ||
      n.indexOf('resumen') === 0 ||
      n.indexOf('resum') === 0
    );
  }

  function isHeaderRowLabel(txt) {
    var n = normText(txt);
    return n === 'asignatura' || n === 'assignatura' || n === 'materia' || n === 'evaluacion' || n === 'avaluacio' || n === 'peso' || n === 'pes' || n === 'nota';
  }

  function scanFinalsSectionHints(ws, rng, startRow) {
    // Look for formulas like G1/C4 or ROUNDUP(G5/C8,0) below "Notes Finals" to detect exact Final rows & ROUNDUP subjects
    var finalWeightRows = {};
    var roundupWeightRows = {};
    var maxR = Math.min(rng.e.r, startRow + 30);
    var maxC = Math.min(rng.e.c, 10);

    for (var r = startRow; r <= maxR; r++) {
      for (var c = rng.s.c; c <= maxC; c++) {
        var cell = getCellRaw(ws, r, c);
        if (!cell || !cell.f) continue;
        var f = String(cell.f);
        var divMatches = f.match(/\/\s*\$?[A-Z]{1,3}\$?(\d+)/gi) || [];
        var hasRoundup = /ROUNDUP|REDONDEAR\.MAS|ARRODONIR\.MES/i.test(f);
        for (var i = 0; i < divMatches.length; i++) {
          var dm = /(\d+)$/.exec(divMatches[i]);
          if (dm) {
            var rowIdx = parseInt(dm[1], 10) - 1;
            finalWeightRows[rowIdx] = true;
            if (hasRoundup) roundupWeightRows[rowIdx] = true;
          }
        }
      }
    }
    return { finalWeightRows: finalWeightRows, roundupWeightRows: roundupWeightRows };
  }

  function parseQuarterSheet(sheetName, ws, warnings) {
    var rng = getSheetRange(ws);
    if (rng.e.r < rng.s.r) return [];

    var merges = buildMergeLookup(ws);
    var cols = detectQuarterColumns(ws, merges, rng);
    if (!cols) {
      warnings.push('Hoja "' + sheetName + '": no se detectó tabla de evaluaciones con pesos (se omitió).');
      return [];
    }

    var maxR = Math.min(rng.e.r, 180);

    // Find stop row (e.g. "Notes Finals" section)
    var stopRow = maxR + 1;
    for (var r = rng.s.r; r <= maxR; r++) {
      var cA = cols.subjectCol >= 0 ? getCellRaw(ws, r, cols.subjectCol) : null;
      var tA = cleanStr(cA && cA.v);
      if (tA && isStopSectionLabel(tA)) {
        stopRow = r;
        break;
      }
      // Also stop if #NAME? block starts after real subjects (e.g. =sort(A1:A22,1,1) in Q3)
      if (cA && isErrorCell(cA) && r > rng.s.r + 3) {
        stopRow = r;
        break;
      }
    }

    var finalsHints = stopRow <= maxR ? scanFinalsSectionHints(ws, rng, stopRow) : { finalWeightRows: {}, roundupWeightRows: {} };

    // Segment rows into subject blocks (works whether subjectCol is merged or unmerged!)
    var blocks = [];
    var curBlock = null;
    var emptyRows = 0;

    for (var row = rng.s.r; row < stopRow; row++) {
      var subCellRaw = cols.subjectCol >= 0 ? getCellRaw(ws, row, cols.subjectCol) : null;
      var subMerge = cols.subjectCol >= 0 ? merges[row + ',' + cols.subjectCol] : null;
      var evalCell = getCellRaw(ws, row, cols.evalNameCol);
      var wCell = getCellRaw(ws, row, cols.weightCol);

      var evalTxt = cleanStr(evalCell && evalCell.v);
      var subTxt = cleanStr(subCellRaw && subCellRaw.v);

      // Skip obvious header row (e.g. "Asignatura | Evaluación | Peso | Nota")
      if (isHeaderRowLabel(subTxt) || (isHeaderRowLabel(evalTxt) && isHeaderRowLabel(cleanStr(wCell && wCell.v)))) {
        continue;
      }

      var startsNewBlock = false;
      if (subTxt && (!subMerge || subMerge.s.r === row)) {
        startsNewBlock = true;
      }

      if (startsNewBlock) {
        var blockEnd = subMerge ? Math.min(subMerge.e.r, stopRow - 1) : row;
        curBlock = {
          name: subTxt,
          startRow: row,
          endRow: blockEnd,
          mergedSpan: Boolean(subMerge && subMerge.e.r > subMerge.s.r),
          difficultyColor: extractCellHexColor(subCellRaw),
          rows: []
        };
        blocks.push(curBlock);
        emptyRows = 0;
      } else if (!curBlock && evalTxt && parseWeightCell(wCell) != null) {
        // Sheet has evaluations without a subject-name column: create 1 default subject named after sheet
        curBlock = {
          name: sheetName,
          startRow: row,
          endRow: row,
          mergedSpan: false,
          difficultyColor: null,
          rows: []
        };
        blocks.push(curBlock);
      }

      if (curBlock) {
        var hasRowContent = Boolean(evalTxt || (wCell && parseWeightCell(wCell) != null));
        if (hasRowContent) {
          emptyRows = 0;
          if (!curBlock.mergedSpan) curBlock.endRow = row;
          if (row <= curBlock.endRow) {
            curBlock.rows.push(row);
          }
        } else {
          emptyRows++;
          if (!curBlock.mergedSpan && emptyRows >= 2) {
            curBlock = null;
          }
        }
      }
    }

    // Parse each subject block into a full UniNotas subject object
    var subjects = [];
    for (var bi = 0; bi < blocks.length; bi++) {
      var blk = blocks[bi];
      if (!blk.rows.length) continue;

      var items = [];
      var addrToNode = {};
      var pendingLiftFormulas = [];
      var finalsRoundingMode = 'normal';

      for (var ri = 0; ri < blk.rows.length; ri++) {
        var rr = blk.rows[ri];
        var eNameCell = getCellRaw(ws, rr, cols.evalNameCol);
        var eWeightCell = getCellRaw(ws, rr, cols.weightCol);
        var eScoreCell = getCellRaw(ws, rr, cols.scoreCol);
        var eEffCell = cols.effScoreCol >= 0 ? getCellRaw(ws, rr, cols.effScoreCol) : null;

        var eName = cleanStr(eNameCell && eNameCell.v);
        var eWeight = parseWeightCell(eWeightCell);
        if (!eName && eWeight == null) continue;
        if (!eName) eName = 'Evaluación ' + (items.length + 1);
        if (eWeight == null) {
          eWeight = 0;
          warnings.push(sheetName + ' → ' + blk.name + ' (' + eName + '): peso no detectado, dejado en 0%.');
        }

        // Check if effScoreCol has a distinct unmerged formula (like MAX recovery or IF lift rule!)
        var effMerge = cols.effScoreCol >= 0 ? merges[rr + ',' + cols.effScoreCol] : null;
        var hasDistinctEff = Boolean(eEffCell && eEffCell.f && (!effMerge || effMerge.s.c === cols.effScoreCol));

        var resolved;
        if (hasDistinctEff) {
          var effExpr = unwrapFormula(eEffCell.f);
          // Check MAX(D7, R5) recovery pattern
          if (/^MAX\s*\(/i.test(effExpr)) {
            resolved = resolveCellToNodeData(ws, merges, rr, cols.effScoreCol, {}, 0, warnings);
          } else if (/^(?:IF|SI)\s*\(\s*([A-Z]{1,3}\d+)\s*=\s*"SI"\s*[,;]\s*([\d.]+)\s*[,;]\s*([A-Z]{1,3}\d+)\s*\)$/i.test(effExpr)) {
            // Pattern: E2 = IF(Y2="SI", 5, D2) where Y2 = IF(AND(D4>=5, D2<5), "SI", "")
            var lm = /^(?:IF|SI)\s*\(\s*([A-Z]{1,3}\d+)\s*=\s*"SI"\s*[,;]\s*([\d.]+)\s*[,;]\s*([A-Z]{1,3}\d+)\s*\)$/i.exec(effExpr);
            resolved = resolveCellToNodeData(ws, merges, rr, cols.scoreCol, {}, 0, warnings);
            var flagRC = addrToRC(lm[1]);
            var flagCell = flagRC ? getCellRaw(ws, flagRC.r, flagRC.c) : null;
            if (flagCell && flagCell.f) {
              var ym = /AND\s*\(\s*(\$?[A-Z]{1,3}\$?\d+)\s*>=\s*([\d.]+)/i.exec(flagCell.f);
              if (ym) {
                resolved.liftFormula = {
                  sourceAddr: ym[1].replace(/\$/g, '').toUpperCase(),
                  triggerMin: parseFloat(ym[2]) || 5,
                  liftTo: parseFloat(lm[2]) || 5
                };
              }
            }
          } else {
            resolved = resolveCellToNodeData(ws, merges, rr, cols.scoreCol, {}, 0, warnings);
          }
        } else {
          resolved = resolveCellToNodeData(ws, merges, rr, cols.scoreCol, {}, 0, warnings);
        }

        if (isErrorCell(eScoreCell) && resolved.children.length === 0) {
          warnings.push(sheetName + ' → ' + blk.name + ' (' + eName + '): fórmula con error en Excel dejada como pendiente.');
        }

        var isFinalRow = Boolean(finalsHints.finalWeightRows[rr]);
        if (finalsHints.roundupWeightRows[rr]) {
          finalsRoundingMode = 'ceil_int';
        }

        var nodeObj = {
          id: makeId('n'),
          name: eName,
          weight: eWeight,
          score: resolved.children.length > 0 ? null : resolved.score,
          isFinal: isFinalRow,
          isBonus: false,
          isExpected: false,
          hasRecovery: resolved.hasRecovery,
          recoveryScore: resolved.recoveryScore,
          liftRule: null,
          calcMode: resolved.calcMode || 'weighted',
          averageEmptyAsZero: false,
          children: resolved.children
        };

        var mainAddr = rcToAddr(rr, cols.scoreCol);
        addrToNode[mainAddr] = nodeObj.id;
        if (resolved.liftFormula) {
          pendingLiftFormulas.push({ targetNode: nodeObj, rule: resolved.liftFormula });
        }
        // Index child source addresses for subnote lift rules (e.g. Expre LG/Persp/Norm)
        (function indexChildren(list) {
          for (var ci = 0; ci < list.length; ci++) {
            var ch = list[ci];
            if (ch._sourceAddr) addrToNode[ch._sourceAddr] = ch.id;
            if (ch._liftFormula) {
              pendingLiftFormulas.push({ targetNode: ch, rule: ch._liftFormula });
              delete ch._liftFormula;
            }
            delete ch._sourceAddr;
            if (ch.children && ch.children.length) indexChildren(ch.children);
          }
        })(nodeObj.children);

        items.push(nodeObj);
      }

      // Inspect subject total formula for flat bonus (+0.15) or extra weighted bonus group (+M19*0.1)
      var bonusPoints = 0;
      var bonusActive = false;
      var totalCell = getCellRaw(ws, blk.startRow, cols.totalCol);
      if (totalCell && totalCell.f) {
        var tf = String(totalCell.f);
        // Detect flat bonus: e.g. IF(G1, ... + 0.15, ...)
        var flatBonusMatch = /\+\s*(0?\.\d+|[12](?:\.\d+)?)\s*(?:[,;)]|$)/.exec(tf);
        if (flatBonusMatch && !/\*/.test(flatBonusMatch[0])) {
          var bv = parseFloat(flatBonusMatch[1]);
          if (bv > 0 && bv <= 2.5) {
            bonusPoints = round2(bv);
            // Check boolean flag cell in IF(G1, ...)
            var flagMatch = /^(?:=)?(?:IF|SI)\s*\(\s*(\$?[A-Z]{1,3}\$?\d+)\s*[,;]/i.exec(tf);
            if (flagMatch) {
              var fRC = addrToRC(flagMatch[1]);
              var fCell = fRC ? getCellRaw(ws, fRC.r, fRC.c) : null;
              bonusActive = fCell ? parseBool(fCell.v) : true;
            } else {
              bonusActive = true;
            }
          }
        }

        // Detect extra weighted bonus term outside the main block rows (e.g. Vehicles +M19*0.1)
        var extraTermRegex = /\+\s*(\$?[A-Z]{1,3}\$?\d+)\s*\*\s*(0?\.\d+|\d+%)/gi;
        var em;
        while ((em = extraTermRegex.exec(tf)) !== null) {
          var exRC = addrToRC(em[1]);
          var exW = parseNum(em[2]);
          if (exRC && exRC.c > cols.totalCol && exW != null && exW > 0) {
            var bonusWeightPct = exW <= 1 ? round2(exW * 100) : round2(exW);
            var bonusResolved = resolveCellToNodeData(ws, merges, exRC.r, exRC.c, {}, 0, warnings);
            // Try finding title to the left of the sub-table (e.g. I19 = "PAC")
            var bonusLabel = 'Bonus extra';
            for (var bc = exRC.c - 1; bc > cols.totalCol; bc--) {
              var bMerge = merges[exRC.r + ',' + bc];
              var bCell = getCell(ws, merges, exRC.r, bc, true);
              var bTxt = cleanStr(bCell && bCell.v);
              if (bMerge && bMerge.e.r > bMerge.s.r && bTxt && parseNum(bTxt) == null) {
                bonusLabel = bTxt;
                break;
              }
            }
            items.push({
              id: makeId('n'),
              name: bonusLabel,
              weight: bonusWeightPct,
              score: bonusResolved.children.length > 0 ? null : bonusResolved.score,
              isFinal: false,
              isBonus: true,
              isExpected: false,
              hasRecovery: false,
              recoveryScore: null,
              liftRule: null,
              calcMode: bonusResolved.calcMode || 'weighted',
              averageEmptyAsZero: false,
              children: bonusResolved.children
            });
          }
        }
      }

      // Wire resolved lift rules whose source node exists in this subject
      for (var li = 0; li < pendingLiftFormulas.length; li++) {
        var lf = pendingLiftFormulas[li];
        var srcId = addrToNode[lf.rule.sourceAddr];
        if (srcId && srcId !== lf.targetNode.id) {
          lf.targetNode.liftRule = {
            sourceNodeId: srcId,
            triggerMin: lf.rule.triggerMin,
            liftTo: lf.rule.liftTo
          };
        }
      }

      // If no explicit Final row was marked by Notes Finals formulas, infer cleanly from name
      var hasAnyFinal = items.some(function (it) { return it.isFinal; });
      if (!hasAnyFinal && items.length > 0) {
        var byNameFinal = items.find(function (it) { return /\bfinal\b/i.test(it.name); })
          || items.find(function (it) { return /parcial\s*2|examen\s*2/i.test(it.name); });
        if (byNameFinal) byNameFinal.isFinal = true;
      }

      subjects.push({
        id: makeId('sub'),
        name: blk.name,
        credits: 6,
        enrollments: 1,
        compensated: false,
        category: 'obligatoria',
        difficultyColor: blk.difficultyColor,
        finalsRoundingMode: finalsRoundingMode,
        sortByWeight: 'none',
        manualGrade: null,
        manualGradeNote: '',
        calcMode: 'weighted',
        averageEmptyAsZero: false,
        bonusPoints: bonusPoints,
        bonusActive: bonusActive,
        items: items,
        _startRow: blk.startRow,
        _endRow: blk.endRow
      });
    }

    return subjects;
  }

  // =========================================================================
  // Post-Import Sanitizer (Guarantees Valid UniNotas v3 State)
  // =========================================================================

  function sanitizeNode(n, validIds) {
    if (!n || typeof n !== 'object') return null;
    var nodeId = (typeof n.id === 'string' && n.id) ? n.id : makeId('n');
    validIds[nodeId] = true;

    var children = [];
    if (Array.isArray(n.children)) {
      for (var i = 0; i < n.children.length; i++) {
        var ch = sanitizeNode(n.children[i], validIds);
        if (ch) children.push(ch);
      }
    }

    var score = parseNum(n.score);
    score = score != null ? round2(clamp(score, 0, 10)) : null;
    var recScore = parseNum(n.recoveryScore);
    recScore = recScore != null ? round2(clamp(recScore, 0, 10)) : null;
    var w = parseNum(n.weight);
    w = w != null ? round2(clamp(w, 0, 100)) : 0;

    return {
      id: nodeId,
      name: cleanStr(n.name) || 'Evaluación',
      weight: w,
      score: children.length > 0 ? null : score,
      isFinal: Boolean(n.isFinal),
      isBonus: Boolean(n.isBonus),
      isExpected: Boolean(n.isExpected) && children.length === 0 && score != null,
      hasRecovery: Boolean(n.hasRecovery) && children.length === 0,
      recoveryScore: (Boolean(n.hasRecovery) && children.length === 0) ? recScore : null,
      liftRule: n.liftRule || null,
      calcMode: n.calcMode === 'average' ? 'average' : 'weighted',
      averageEmptyAsZero: Boolean(n.averageEmptyAsZero),
      children: children
    };
  }

  function pruneInvalidLiftRules(items, validIds) {
    for (var i = 0; i < items.length; i++) {
      var n = items[i];
      if (n.liftRule) {
        if (!n.liftRule.sourceNodeId || !validIds[n.liftRule.sourceNodeId] || n.liftRule.sourceNodeId === n.id) {
          n.liftRule = null;
        } else {
          n.liftRule = {
            sourceNodeId: n.liftRule.sourceNodeId,
            triggerMin: clamp(parseNum(n.liftRule.triggerMin) != null ? parseNum(n.liftRule.triggerMin) : 5, 0, 10),
            liftTo: clamp(parseNum(n.liftRule.liftTo) != null ? parseNum(n.liftRule.liftTo) : 5, 0, 10)
          };
        }
      }
      if (n.children && n.children.length) pruneInvalidLiftRules(n.children, validIds);
    }
  }

  function sanitizeImportedState(rawState, baseSettings) {
    var defColors = (global.UniDefaultData && global.UniDefaultData.getDefaultFinalsColors)
      ? global.UniDefaultData.getDefaultFinalsColors()
      : { achieved: '#10b981', compensable: '#06b6d4', easy: '#22c55e', medium: '#f59e0b', hard: '#f97316', veryHard: '#ef4444', impossible: '#64748b', easyMax: 4, mediumMax: 6.5, hardMax: 8.5 };

    var bs = baseSettings || {};
    var rs = (rawState && rawState.settings) || {};

    var passG = parseNum(rs.passGrade) != null ? clamp(parseNum(rs.passGrade), 1, 10) : (bs.passGrade || 5.0);
    var compG = parseNum(rs.compMinGrade) != null ? clamp(parseNum(rs.compMinGrade), 0, passG) : (bs.compMinGrade || 4.0);
    var totalCr = parseNum(rs.totalCredits) != null ? clamp(Math.round(parseNum(rs.totalCredits)), 30, 500) : (bs.totalCredits || 240);

    var cleanQuarters = [];
    var rawQ = Array.isArray(rawState && rawState.quarters) ? rawState.quarters : [];
    for (var qi = 0; qi < rawQ.length; qi++) {
      var q = rawQ[qi];
      if (!q || typeof q !== 'object') continue;
      var qSubs = [];
      var rawSubs = Array.isArray(q.subjects) ? q.subjects : [];
      for (var si = 0; si < rawSubs.length; si++) {
        var sub = rawSubs[si];
        if (!sub || typeof sub !== 'object') continue;
        var validIds = {};
        var items = [];
        if (Array.isArray(sub.items)) {
          for (var ii = 0; ii < sub.items.length; ii++) {
            var sn = sanitizeNode(sub.items[ii], validIds);
            if (sn) items.push(sn);
          }
        }
        pruneInvalidLiftRules(items, validIds);

        var cr = parseNum(sub.credits);
        cr = (cr != null && cr > 0 && cr <= 60) ? round2(cr) : 6;
        var enr = parseNum(sub.enrollments);
        enr = (enr != null && enr >= 1 && enr <= 10) ? Math.round(enr) : 1;
        var cat = ['obligatoria', 'optativa', 'proyecto'].indexOf(sub.category) !== -1 ? sub.category : 'obligatoria';
        var rnd = ['normal', 'ceil_dec', 'ceil_int', 'round_int'].indexOf(sub.finalsRoundingMode) !== -1 ? sub.finalsRoundingMode : 'normal';

        qSubs.push({
          id: (typeof sub.id === 'string' && sub.id) ? sub.id : makeId('sub'),
          name: cleanStr(sub.name) || ('Asignatura ' + (qSubs.length + 1)),
          credits: cr,
          enrollments: enr,
          compensated: Boolean(sub.compensated),
          category: cat,
          difficultyColor: (typeof sub.difficultyColor === 'string' && /^#[0-9a-f]{6}$/i.test(sub.difficultyColor)) ? sub.difficultyColor : null,
          finalsRoundingMode: rnd,
          sortByWeight: 'none',
          manualGrade: null,
          manualGradeNote: '',
          calcMode: sub.calcMode === 'average' ? 'average' : 'weighted',
          averageEmptyAsZero: Boolean(sub.averageEmptyAsZero),
          bonusPoints: parseNum(sub.bonusPoints) != null ? round2(clamp(parseNum(sub.bonusPoints), 0, 5)) : 0,
          bonusActive: Boolean(sub.bonusActive),
          items: items
        });
      }

      cleanQuarters.push({
        id: (typeof q.id === 'string' && q.id) ? q.id : makeId('q'),
        name: cleanStr(q.name) || ('Q' + (cleanQuarters.length + 1)),
        phase: q.phase === 2 ? 2 : 1,
        subjects: qSubs
      });
    }

    if (cleanQuarters.length === 0) {
      cleanQuarters.push({ id: makeId('q'), name: 'Q1', phase: 1, subjects: [] });
    }

    var cleanExtras = [];
    var rawExtras = Array.isArray(rawState && rawState.extraCredits) ? rawState.extraCredits : [];
    for (var ei = 0; ei < rawExtras.length; ei++) {
      var ex = rawExtras[ei];
      var exCr = parseNum(ex && ex.credits);
      var exName = cleanStr(ex && ex.name);
      if (exName && exCr != null && exCr > 0 && exCr <= 60) {
        cleanExtras.push({ id: makeId('ec'), name: exName, credits: round2(exCr) });
      }
    }

    return {
      version: 3,
      settings: {
        degreeName: cleanStr(rs.degreeName) || bs.degreeName || 'Mi Grado Universitario',
        totalCredits: totalCr,
        passGrade: passG,
        compMinGrade: compG,
        includeLastQuarterInGPA: typeof rs.includeLastQuarterInGPA === 'boolean' ? rs.includeLastQuarterInGPA : false,
        phase1MaxComp: bs.phase1MaxComp != null ? bs.phase1MaxComp : 2,
        phase2MaxCompLow: bs.phase2MaxCompLow != null ? bs.phase2MaxCompLow : 2,
        phase2MaxCompHigh: bs.phase2MaxCompHigh != null ? bs.phase2MaxCompHigh : 3,
        phase2HighThreshold: bs.phase2HighThreshold != null ? bs.phase2HighThreshold : 5.5,
        finalsColors: Object.assign({}, defColors, bs.finalsColors || {})
      },
      extraCredits: cleanExtras,
      quarters: cleanQuarters
    };
  }

  // =========================================================================
  // Master Workbook Parser
  // =========================================================================

  function matchGlobalToQuarterSubjects(globalSubs, sheetSubs, sheetName) {
    // Match each sheet subject to its corresponding Global row via:
    //  1) Exact sheetRef row match (e.g. Global B12 ='Q2'!F9 -> Q2 row 9 Expressio Grafica!)
    //  2) Normalized exact/prefix name match
    //  3) Positional fallback if counts match
    var usedGlobal = {};

    function applyGlobalMeta(sub, gSub) {
      sub.credits = gSub.credits;
      sub.enrollments = gSub.enrollments;
      sub.compensated = gSub.compensated;
    }

    // Pass 1: formula cell reference match
    for (var si = 0; si < sheetSubs.length; si++) {
      var sSub = sheetSubs[si];
      for (var gi = 0; gi < globalSubs.length; gi++) {
        if (usedGlobal[gi]) continue;
        var gSub = globalSubs[gi];
        if (gSub.sheetRef && normText(gSub.sheetRef.sheetName) === normText(sheetName)) {
          if (gSub.sheetRef.row >= sSub._startRow && gSub.sheetRef.row <= sSub._endRow) {
            applyGlobalMeta(sSub, gSub);
            usedGlobal[gi] = true;
            sSub._matchedGlobal = true;
            break;
          }
        }
      }
    }

    // Pass 2: fuzzy name match (exact or prefix, e.g. "Expre" <-> "Expressio Grafica")
    for (var si2 = 0; si2 < sheetSubs.length; si2++) {
      var sSub2 = sheetSubs[si2];
      if (sSub2._matchedGlobal) continue;
      var sn = normText(sSub2.name);
      for (var gi2 = 0; gi2 < globalSubs.length; gi2++) {
        if (usedGlobal[gi2]) continue;
        var gn = normText(globalSubs[gi2].name);
        if (sn === gn || (gn.length >= 4 && sn.indexOf(gn) === 0) || (sn.length >= 4 && gn.indexOf(sn) === 0)) {
          applyGlobalMeta(sSub2, globalSubs[gi2]);
          usedGlobal[gi2] = true;
          sSub2._matchedGlobal = true;
          break;
        }
      }
    }

    // Pass 3: append any unmatched Global subjects that weren't in the detail sheet
    for (var gi3 = 0; gi3 < globalSubs.length; gi3++) {
      if (usedGlobal[gi3]) continue;
      var rem = globalSubs[gi3];
      sheetSubs.push({
        id: makeId('sub'),
        name: rem.name,
        credits: rem.credits,
        enrollments: rem.enrollments,
        compensated: rem.compensated,
        category: 'obligatoria',
        difficultyColor: null,
        finalsRoundingMode: 'normal',
        sortByWeight: 'none',
        manualGrade: null,
        manualGradeNote: '',
        calcMode: 'weighted',
        averageEmptyAsZero: false,
        bonusPoints: 0,
        bonusActive: false,
        items: [
          {
            id: makeId('n'),
            name: 'Nota global',
            weight: 100,
            score: rem.fallbackGrade,
            isFinal: true,
            isBonus: false,
            isExpected: false,
            hasRecovery: false,
            recoveryScore: null,
            liftRule: null,
            calcMode: 'weighted',
            averageEmptyAsZero: false,
            children: []
          }
        ]
      });
    }

    // Cleanup internal helper fields
    for (var k = 0; k < sheetSubs.length; k++) {
      delete sheetSubs[k]._startRow;
      delete sheetSubs[k]._endRow;
      delete sheetSubs[k]._matchedGlobal;
    }
  }

  function parseWorkbook(wb, baseSettings) {
    if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0) {
      throw new Error('El archivo Excel no contiene hojas válidas.');
    }

    var warnings = [];
    var globalSheetName = null;
    var detailSheetNames = [];

    for (var i = 0; i < wb.SheetNames.length; i++) {
      var sn = wb.SheetNames[i];
      var ws = wb.Sheets[sn];
      if (!ws) continue;
      if (!globalSheetName && isLikelyGlobalSheet(sn, ws)) {
        globalSheetName = sn;
      } else {
        detailSheetNames.push(sn);
      }
    }

    var globalInfo = null;
    if (globalSheetName) {
      try {
        globalInfo = parseGlobalSheet(wb.Sheets[globalSheetName], wb.SheetNames, warnings);
      } catch (err) {
        warnings.push('No se pudo leer completamente la hoja "' + globalSheetName + '": se importarán las hojas de cuatrimestres.');
      }
    } else {
      warnings.push('No se encontró hoja "Global": créditos asignados por defecto a 6 ECTS (puedes ajustarlos después).');
    }

    // Parse all detail quarter sheets
    var parsedBySheetNorm = {};
    var parsedDetailOrder = [];
    for (var di = 0; di < detailSheetNames.length; di++) {
      var dName = detailSheetNames[di];
      try {
        var subs = parseQuarterSheet(dName, wb.Sheets[dName], warnings);
        if (subs.length > 0) {
          parsedBySheetNorm[normText(dName)] = { name: dName, subjects: subs };
          parsedDetailOrder.push(normText(dName));
        }
      } catch (err) {
        warnings.push('Hoja "' + dName + '" presentó un error y se omitió parcialmente.');
      }
    }

    // Combine Global order + Detail sheets
    var quarters = [];
    var consumedDetail = {};

    if (globalInfo && globalInfo.quarters.length > 0) {
      for (var gqi = 0; gqi < globalInfo.quarters.length; gqi++) {
        var gq = globalInfo.quarters[gqi];
        var gqKey = normText(gq.name);

        // Try matching detail sheet by name, cross-sheet formula ref, OR quarter number (e.g. "Cuatri 4" <-> "Q4")
        var matchedKey = parsedBySheetNorm[gqKey] ? gqKey : null;
        if (!matchedKey) {
          for (var sIdx = 0; sIdx < gq.subjects.length; sIdx++) {
            var ref = gq.subjects[sIdx].sheetRef;
            if (ref && parsedBySheetNorm[normText(ref.sheetName)]) {
              matchedKey = normText(ref.sheetName);
              break;
            }
          }
        }
        var qNum = extractQuarterOrderNum(gq.name);
        if (!matchedKey && qNum !== 999) {
          for (var dk = 0; dk < parsedDetailOrder.length; dk++) {
            var candKey = parsedDetailOrder[dk];
            if (!consumedDetail[candKey] && extractQuarterOrderNum(parsedBySheetNorm[candKey].name) === qNum) {
              matchedKey = candKey;
              break;
            }
          }
        }
        var phase = (qNum !== 999) ? (qNum <= 2 ? 1 : 2) : (gqi < 2 ? 1 : 2);

        if (matchedKey && !consumedDetail[matchedKey]) {
          consumedDetail[matchedKey] = true;
          var dObj = parsedBySheetNorm[matchedKey];
          matchGlobalToQuarterSubjects(gq.subjects, dObj.subjects, dObj.name);
          quarters.push({
            id: makeId('q'),
            name: gq.name,
            phase: phase,
            subjects: dObj.subjects
          });
        } else {
          // Quarter exists only in Global (no detail sheet)
          var fallbackSubs = gq.subjects.map(function (gs) {
            return {
              id: makeId('sub'),
              name: gs.name,
              credits: gs.credits,
              enrollments: gs.enrollments,
              compensated: gs.compensated,
              category: 'obligatoria',
              difficultyColor: null,
              finalsRoundingMode: 'normal',
              sortByWeight: 'none',
              manualGrade: null,
              manualGradeNote: '',
              calcMode: 'weighted',
              averageEmptyAsZero: false,
              bonusPoints: 0,
              bonusActive: false,
              items: [
                {
                  id: makeId('n'),
                  name: 'Nota global',
                  weight: 100,
                  score: gs.fallbackGrade,
                  isFinal: true,
                  isBonus: false,
                  isExpected: false,
                  hasRecovery: false,
                  recoveryScore: null,
                  liftRule: null,
                  calcMode: 'weighted',
                  averageEmptyAsZero: false,
                  children: []
                }
              ]
            };
          });
          warnings.push('Cuatrimestre "' + gq.name + '": no tenía hoja de detalle, importado con las notas de Global.');
          quarters.push({
            id: makeId('q'),
            name: gq.name,
            phase: phase,
            subjects: fallbackSubs
          });
        }
      }
    }

    // Add any remaining detail sheets not referenced in Global (sorted naturally: Q1, Q2, Q3, Q4...)
    var extraKeys = parsedDetailOrder.filter(function (k) { return !consumedDetail[k]; });
    extraKeys.sort(function (a, b) {
      var na = extractQuarterOrderNum(parsedBySheetNorm[a].name);
      var nb = extractQuarterOrderNum(parsedBySheetNorm[b].name);
      if (na !== nb) return na - nb;
      return parsedBySheetNorm[a].name.localeCompare(parsedBySheetNorm[b].name);
    });

    for (var ek = 0; ek < extraKeys.length; ek++) {
      var obj = parsedBySheetNorm[extraKeys[ek]];
      for (var si3 = 0; si3 < obj.subjects.length; si3++) {
        delete obj.subjects[si3]._startRow;
        delete obj.subjects[si3]._endRow;
      }
      var ord = extractQuarterOrderNum(obj.name);
      var ph = (ord !== 999) ? (ord <= 2 ? 1 : 2) : (quarters.length < 2 ? 1 : 2);
      quarters.push({
        id: makeId('q'),
        name: obj.name,
        phase: ph,
        subjects: obj.subjects
      });
    }

    // Sort final quarters cleanly if all have Q-numbers (so Q3 doesn't end up before Q1)
    var allNumbered = quarters.length > 1 && quarters.every(function (q) { return extractQuarterOrderNum(q.name) !== 999; });
    if (allNumbered) {
      quarters.sort(function (a, b) { return extractQuarterOrderNum(a.name) - extractQuarterOrderNum(b.name); });
    }

    var totalSubjects = quarters.reduce(function (acc, q) { return acc + q.subjects.length; }, 0);
    if (totalSubjects === 0) {
      throw new Error('No se encontraron asignaturas reconocibles en este archivo Excel. Comprueba que contiene al menos una hoja tipo Global o Q1/Q2/Q3.');
    }

    var rawState = {
      version: 3,
      settings: {
        totalCredits: globalInfo && globalInfo.totalCredits != null ? globalInfo.totalCredits : undefined,
        includeLastQuarterInGPA: globalInfo && globalInfo.includeLastQuarterInGPA != null ? globalInfo.includeLastQuarterInGPA : false
      },
      extraCredits: globalInfo ? globalInfo.extraCredits : [],
      quarters: quarters
    };

    var sanitized = sanitizeImportedState(rawState, baseSettings);

    // Final validation through UniEngine if loaded (guarantees zero runtime crashes!)
    var evalSummary = null;
    if (global.UniEngine && typeof global.UniEngine.evaluateAll === 'function') {
      evalSummary = global.UniEngine.evaluateAll(sanitized);
    }

    var totalNodes = 0;
    var pendingNodes = 0;
    function countNodes(list) {
      for (var idx = 0; idx < list.length; idx++) {
        totalNodes++;
        if (list[idx].children && list[idx].children.length) countNodes(list[idx].children);
        else if (list[idx].score == null) pendingNodes++;
      }
    }
    sanitized.quarters.forEach(function (q) {
      q.subjects.forEach(function (s) { countNodes(s.items); });
    });

    return {
      state: sanitized,
      evalSummary: evalSummary,
      warnings: warnings,
      stats: {
        sheetsRead: wb.SheetNames.length,
        hasGlobal: Boolean(globalSheetName),
        quartersCount: sanitized.quarters.length,
        subjectsCount: totalSubjects,
        evaluationsCount: totalNodes,
        pendingNodesCount: pendingNodes,
        extraCreditsCount: sanitized.extraCredits.length
      }
    };
  }

  async function importFromFile(file, baseSettings) {
    if (!file) throw new Error('No se seleccionó ningún archivo.');
    if (typeof file.size === 'number' && file.size > MAX_EXCEL_FILE_BYTES) {
      throw new Error('El archivo supera el tamaño máximo permitido (10 MB).');
    }
    var XLSX = await ensureXlsxLoaded();
    var buf = await file.arrayBuffer();
    var wb;
    try {
      wb = XLSX.read(buf, { type: 'array', cellFormula: true, cellNF: true, cellStyles: true });
    } catch (e) {
      throw new Error('El archivo no parece un Excel (.xlsx / .xls / .ods) válido.');
    }
    var result = parseWorkbook(wb, baseSettings);
    result.fileName = file.name || 'archivo.xlsx';
    return result;
  }

  global.UniExcelImporter = {
    importFromFile: importFromFile,
    parseWorkbook: parseWorkbook,
    sanitizeImportedState: sanitizeImportedState
  };
})(window);
