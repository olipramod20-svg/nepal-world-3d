/**
 * Nepal World 3D — Crash Shield & Runtime Diagnostics (js/core/debug.js)
 * Phase 1 / 200+
 *
 * Catches runtime errors & unhandled rejections with exact file:line:col,
 * guards against NaN camera/player coordinates, monitors module health,
 * and gives 1-tap Copy Diagnostics on both Windows and Android.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/core/debug.js');
  }

  const errorHistory = [];
  const MAX_ERRORS = 25;

  function el(id) {
    return document.getElementById(id);
  }

  function formatErrorRecord(record) {
    if (!record) return 'No errors recorded.';
    const lines = [
      '=== Nepal World 3D — Crash Shield Report ===',
      'Phase: ' + WORLD.state.phase + ' (' + WORLD.state.version + ')',
      'Time: ' + (record.time || new Date().toISOString()),
      'Module: ' + (record.module || 'unknown'),
      'Context: ' + (record.context || 'runtime'),
      'Message: ' + (record.message || 'Unknown error'),
    ];
    if (record.location) {
      lines.push('Location: ' + record.location);
    }
    if (record.stack) {
      lines.push('');
      lines.push(record.stack.split('\n').slice(0, 8).join('\n'));
    }
    lines.push('');
    const snap = WORLD.api.getStatsSnapshot();
    lines.push(
      'Stats: cities=' + snap.cities +
      ', landmarks=' + snap.landmarks +
      ', jungles=' + snap.jungles +
      ', roads=' + snap.roads +
      ', rivers=' + snap.rivers +
      ', fps=' + snap.fps
    );
    lines.push(
      'Camera: x=' + Math.round(WORLD.state.camera.x) +
      ', z=' + Math.round(WORLD.state.camera.z) +
      ', zoom=' + WORLD.state.camera.zoom.toFixed(2)
    );
    return lines.join('\n');
  }

  function buildFullDiagnosticText() {
    if (errorHistory.length > 0) {
      return formatErrorRecord(errorHistory[0]);
    }
    const snap = WORLD.api.getStatsSnapshot();
    const health = WORLD.api.getModuleHealthList();
    const lines = [
      '=== Nepal World 3D — Health Report (OK) ===',
      'Phase: ' + WORLD.state.phase + ' (' + WORLD.state.version + ')',
      'Time: ' + new Date().toISOString(),
      'World: ' + snap.cities + ' cities, ' + snap.landmarks + ' landmarks, ' +
        snap.jungles + ' jungles, ' + snap.roads + ' roads, ' + snap.rivers + ' rivers',
      'FPS: ' + snap.fps,
      'Modules:',
    ];
    for (let i = 0; i < health.length; i++) {
      const m = health[i];
      lines.push('  - [' + m.status.toUpperCase() + '] ' + m.name + (m.note ? ': ' + m.note : ''));
    }
    return lines.join('\n');
  }

  function renderHealthList() {
    const container = el('shield-modules');
    if (!container) return;
    const list = WORLD.api.getModuleHealthList();
    container.innerHTML = '';
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const row = document.createElement('div');
      row.className = 'module-row';
      const left = document.createElement('span');
      left.textContent = item.name + (item.note ? ' — ' + item.note : '');
      const right = document.createElement('span');
      if (item.status === 'ok') {
        right.className = 'status-ok';
        right.textContent = 'OK';
      } else if (item.status === 'warn') {
        right.className = 'status-warn';
        right.textContent = 'WARN';
      } else {
        right.className = 'status-err';
        right.textContent = 'ERROR';
      }
      row.appendChild(left);
      row.appendChild(right);
      container.appendChild(row);
    }
  }

  function openShield(isError, record) {
    const modal = el('crash-shield');
    const title = el('shield-title');
    const sub = el('shield-sub');
    const box = el('shield-error-box');
    if (!modal) return;

    if (title) {
      title.textContent = isError
        ? 'Crash Shield Caught an Error'
        : 'System Health & Diagnostics';
    }
    if (sub) {
      sub.textContent = isError
        ? 'Game kept running safely. Tap Copy Diagnostics and send it to fix fast.'
        : 'All registered Phase 1+ modules and live counts.';
    }
    if (box) {
      if (isError && record) {
        box.textContent = formatErrorRecord(record);
        box.classList.remove('hidden');
      } else if (errorHistory.length > 0) {
        box.textContent = formatErrorRecord(errorHistory[0]);
        box.classList.remove('hidden');
      } else {
        box.classList.add('hidden');
      }
    }
    renderHealthList();
    modal.classList.remove('hidden');
  }

  function closeShield() {
    const modal = el('crash-shield');
    if (modal) modal.classList.add('hidden');
  }

  function showError(record) {
    const normalized = Object.assign(
      {
        module: 'runtime',
        context: 'global',
        message: 'Unexpected error',
        time: new Date().toISOString(),
      },
      record
    );
    errorHistory.unshift(normalized);
    if (errorHistory.length > MAX_ERRORS) {
      errorHistory.length = MAX_ERRORS;
    }
    openShield(true, normalized);
  }

  async function copyDiagnostics() {
    const text = buildFullDiagnosticText();
    const btn = el('btn-copy-error');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (btn) {
        const old = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(function () { btn.textContent = old; }, 1600);
      }
    } catch {
      if (btn) btn.textContent = 'Select text above';
    }
  }

  function bindGlobalHandlers() {
    global.addEventListener('error', function (event) {
      const loc = event.filename
        ? event.filename + ':' + (event.lineno || 0) + ':' + (event.colno || 0)
        : 'unknown location';
      showError({
        module: 'window',
        context: 'error',
        message: event.message || 'Script error',
        location: loc,
        stack: event.error && event.error.stack ? event.error.stack : '',
      });
    });

    global.addEventListener('unhandledrejection', function (event) {
      const reason = event.reason;
      showError({
        module: 'promise',
        context: 'unhandledrejection',
        message: reason && reason.message ? reason.message : String(reason),
        stack: reason && reason.stack ? reason.stack : '',
      });
    });
  }

  function bindUiButtons() {
    const btnHealth = el('btn-health');
    const btnClose = el('btn-close-shield');
    const btnCopy = el('btn-copy-error');
    const btnReload = el('btn-reload-safe');

    if (btnHealth) btnHealth.addEventListener('click', function () { openShield(false); });
    if (btnClose) btnClose.addEventListener('click', closeShield);
    if (btnCopy) btnCopy.addEventListener('click', function () { void copyDiagnostics(); });
    if (btnReload) btnReload.addEventListener('click', function () { global.location.reload(); });
  }

  WORLD.debug = {
    showError,
    openShield,
    closeShield,
    copyDiagnostics,
    getErrors: function () { return errorHistory.slice(); },
    runSelfTest: function () {
      WORLD.api.guardCameraAndPlayer();
      const snap = WORLD.api.getStatsSnapshot();
      const ok = snap.cities >= 50 && snap.jungles >= 6 && Number.isFinite(WORLD.state.camera.x);
      WORLD.api.setModuleHealth(
        'core/debug',
        ok ? 'ok' : 'warn',
        ok ? 'Crash Shield active · ' + snap.cities + ' cities verified' : 'Atlas count below target'
      );
      return ok;
    },
  };

  bindGlobalHandlers();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindUiButtons);
  } else {
    bindUiButtons();
  }

  WORLD.hooks.on('health:updated', renderHealthList, 'core/debug');
  WORLD.api.setModuleHealth('core/debug', 'ok', 'Crash Shield armed');
  /* __CBP_INSERT__ */
})(window);