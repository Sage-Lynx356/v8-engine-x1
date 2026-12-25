import {
  CATEGORIES,
  CATEGORY_META,
  ENGINE_MODULES,
  FIRING_ORDER,
  FUEL_PROFILES,
  VIEW_PRESETS,
} from './data.js';
import { V8EngineScene } from './engine3d.js';

// Application State
const state = {
  filter: 'all',
  selectedId: 'block',
  exploded: false,
  explodeValue: 0,
  rpm: 1800,
  throttle: 45, // 0..100
  fuelId: 'ron98',
  activeView: 'orbit',
  autoOrbit: false,
  slowMo: false,
  cutaway: true,
};

function getFuel() {
  return FUEL_PROFILES.find((f) => f.id === state.fuelId) || FUEL_PROFILES[1];
}

// Compute realistic naturally-aspirated/twin-scroll 4.0L V8 torque & power curve
function computeMetrics() {
  const fuel = getFuel();
  const rpm = state.rpm;
  const load = state.throttle / 100;
  if (rpm <= 0) {
    return { torque: 0, powerPs: 0, coolant: 26, oilBar: 0.0, egt: 24 };
  }
  const n = rpm / 8200;
  // Broad flat torque plateau peaking around 4800-5500 RPM
  const torqueShape = 0.56 + 0.44 * Math.exp(-Math.pow((n - 0.62) / 0.36, 2));
  const torque = Math.round(720 * torqueShape * (0.28 + 0.72 * load) * fuel.torqueMul);
  const powerKw = (torque * rpm) / 9549;
  const powerPs = Math.round(powerKw * 1.35962 * (fuel.powerMul / fuel.torqueMul));
  const coolant = Math.round(86 + n * 14 + load * 6 + fuel.thermalBias * 0.08);
  const oilBar = (1.6 + n * 3.8 + load * 0.4).toFixed(1);
  const egt = Math.round(320 + n * 520 * (0.5 + 0.5 * load) + fuel.thermalBias);
  return { torque, powerPs, coolant, oilBar, egt };
}

function initUI() {
  const app = document.getElementById('stage');
  const scene = new V8EngineScene(app, {
    onSelectModule: (id) => selectModule(id),
  });

  // DOM Elements
  const partsList = document.getElementById('parts-list');
  const filterRow = document.getElementById('filter-row');
  const fuelRow = document.getElementById('fuel-row');
  const calloutLayer = document.getElementById('callouts');
  const calloutSvg = document.getElementById('callout-lines');
  const explodeBtn = document.getElementById('explode-btn');
  const explodeLabel = document.getElementById('explode-btn-label');
  const explodeSlider = document.getElementById('explode-slider');
  const explodePct = document.getElementById('explode-pct');
  const rpmSlider = document.getElementById('rpm-slider');
  const rpmVal = document.getElementById('rpm-val');
  const rpmSub = document.getElementById('rpm-sub');
  const throttleSlider = document.getElementById('throttle-slider');
  const throttlePct = document.getElementById('throttle-pct');
  const throttleBar = document.getElementById('throttle-bar');
  const fuelAfr = document.getElementById('fuel-afr');
  const statusPill = document.getElementById('status-pill');
  const statusText = document.getElementById('status-text');
  const footerState = document.getElementById('footer-state');
  const fpsVal = document.getElementById('fps-val');
  const gaugeArc = document.getElementById('gauge-arc');
  const gaugeVal = document.getElementById('gauge-val');
  const tmTorque = document.getElementById('tm-torque');
  const tmPower = document.getElementById('tm-power');
  const tmOil = document.getElementById('tm-oil');
  const cylStrip = document.getElementById('cyl-strip');
  const fireCanvas = document.getElementById('fire-canvas');
  const fireCtx = fireCanvas.getContext('2d');

  // Build 8-cylinder firing strip in exact 1-8-4-3-6-5-7-2 order
  const cylCells = new Map();
  for (const f of FIRING_ORDER) {
    const el = document.createElement('div');
    el.className = 'cyl-cell';
    el.textContent = String(f.cyl);
    cylStrip.appendChild(el);
    cylCells.set(f.cyl, el);
  }

  // Build floating 3D callout tags
  const calloutEls = new Map();
  for (const m of ENGINE_MODULES) {
    const btn = document.createElement('button');
    btn.className = 'callout-tag';
    btn.type = 'button';
    btn.innerHTML = `<span class="c-num">${m.num}</span><span>${m.name}</span>`;
    btn.addEventListener('click', () => selectModule(m.id));
    calloutLayer.appendChild(btn);
    calloutEls.set(m.id, btn);
  }

  // Render category filter tabs
  function renderFilters() {
    filterRow.innerHTML = '';
    for (const cat of CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-btn ${state.filter === cat.id ? 'is-active' : ''}`;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        state.filter = cat.id;
        renderFilters();
        renderParts();
      });
      filterRow.appendChild(btn);
    }
  }

  // Render left panel 14-module list
  function renderParts() {
    partsList.innerHTML = '';
    const items = ENGINE_MODULES.filter(
      (m) => state.filter === 'all' || m.category === state.filter
    );
    for (const m of items) {
      const cm = CATEGORY_META[m.category];
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `part-row ${state.selectedId === m.id ? 'is-active' : ''}`;
      row.dataset.id = m.id;
      row.innerHTML = `
        <span class="p-num">${m.num}</span>
        <span>
          <div class="p-name">${m.name}</div>
          <div class="p-en">${m.en}</div>
        </span>
        <span class="p-tag"><i style="background:${cm.dot};box-shadow:0 0 6px ${cm.dot}"></i>${cm.short}</span>
      `;
      row.addEventListener('click', () => selectModule(m.id));
      partsList.appendChild(row);
    }
  }

  // Render right panel module detail
  function renderModuleDetail() {
    const m = ENGINE_MODULES.find((x) => x.id === state.selectedId) || ENGINE_MODULES[0];
    const cm = CATEGORY_META[m.category];
    document.getElementById('mod-code').textContent = m.code;
    document.getElementById('mod-num').textContent = m.num;
    document.getElementById('mod-cat').textContent = cm.label;
    document.getElementById('mod-title').textContent = m.name;
    document.getElementById('mod-en').textContent = m.en;
    document.getElementById('mod-brief').textContent = m.brief;
    document.getElementById('mod-mat').textContent = m.material;
    document.getElementById('mod-mass').textContent = m.mass;
    document.getElementById('mod-conf').textContent = m.confidence;

    const specsWrap = document.getElementById('mod-specs');
    specsWrap.innerHTML = m.specs
      .map(
        (s) => `
        <div class="ms-card">
          <div class="ms-k">${s.k}</div>
          <div class="ms-v">${s.v}<small>${s.u}</small></div>
        </div>`
      )
      .join('');

    for (const [id, el] of calloutEls.entries()) {
      el.classList.toggle('is-active', id === m.id);
    }
  }

  function selectModule(id) {
    state.selectedId = id;
    scene.setSelectedModule(id);
    renderParts();
    renderModuleDetail();
  }

  // Render fuel selector chips
  function renderFuels() {
    fuelRow.innerHTML = '';
    for (const f of FUEL_PROFILES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fuel-chip ${state.fuelId === f.id ? 'is-active' : ''}`;
      btn.innerHTML = `<i style="background:${f.color};box-shadow:0 0 6px ${f.color}"></i>${f.label}`;
      btn.addEventListener('click', () => {
        state.fuelId = f.id;
        scene.setFuelProfile(f);
        renderFuels();
        updateTelemetry();
      });
      fuelRow.appendChild(btn);
    }
  }

  // Update RPM gauge, numeric readouts & status badges
  function updateTelemetry() {
    const fuel = getFuel();
    const m = computeMetrics();
    const frac = state.rpm / 8200;
    const circumference = 2 * Math.PI * 44; // r = 44

    gaugeArc.setAttribute('stroke-dasharray', String(circumference));
    gaugeArc.setAttribute('stroke-dashoffset', String(circumference * (1 - frac)));
    gaugeArc.setAttribute('stroke', state.rpm > 6800 ? '#ff7b43' : fuel.color);
    gaugeVal.textContent = (state.rpm / 1000).toFixed(1);

    tmTorque.innerHTML = `${m.torque}<small>Nm</small>`;
    tmPower.innerHTML = `${m.powerPs}<small>PS</small>`;
    tmOil.innerHTML = `${m.oilBar}<small>bar · ${m.egt}°C</small>`;

    throttlePct.textContent = `${state.throttle}%`;
    throttleBar.style.width = `${state.throttle}%`;
    throttleBar.style.background = `linear-gradient(90deg, #0b6976, ${fuel.color})`;
    fuelAfr.textContent = `${fuel.short} · AFR ${fuel.afr}`;
    document.getElementById('tele-fuel').textContent = `${fuel.short} / ${fuel.octane}`;

    rpmVal.textContent = `${state.rpm.toLocaleString()} RPM`;
    rpmSub.textContent = state.rpm === 0 ? 'STOPPED' : state.rpm <= 1100 ? 'IDLE' : state.rpm >= 7000 ? 'REDLINE' : 'ACTIVE LOAD';

    const running = state.rpm > 0;
    statusPill.classList.toggle('is-idle', !running);
    statusText.textContent = running ? (state.slowMo ? 'SLOW-MO OK' : 'IGNITION OK') : 'ENGINE OFF';
    footerState.textContent = running ? 'ENGINE LIVE · 90° CROSS-PLANE' : 'STANDBY · IGNITION OFF';
  }

  function applyExplode(val) {
    state.explodeValue = Math.max(0, Math.min(100, Math.round(val)));
    state.exploded = state.explodeValue >= 50;
    explodeSlider.value = String(state.explodeValue);
    explodePct.textContent = `${state.explodeValue}%`;
    explodeLabel.textContent = state.exploded ? '完成拆解' : '一键拆解';
    explodeBtn.classList.toggle('is-exploded', state.exploded);
    scene.setExplode(state.explodeValue / 100);
  }

  // Controls Event Wiring
  explodeBtn.addEventListener('click', () => applyExplode(state.exploded ? 0 : 100));
  explodeSlider.addEventListener('input', (e) => applyExplode(Number(e.target.value)));

  rpmSlider.addEventListener('input', (e) => {
    state.rpm = Number(e.target.value);
    scene.setRPM(state.rpm);
    updateTelemetry();
  });
  document.getElementById('rpm-down').addEventListener('click', () => {
    state.rpm = Math.max(0, state.rpm - 500);
    rpmSlider.value = String(state.rpm);
    scene.setRPM(state.rpm);
    updateTelemetry();
  });
  document.getElementById('rpm-up').addEventListener('click', () => {
    state.rpm = Math.min(8200, state.rpm + 500);
    rpmSlider.value = String(state.rpm);
    scene.setRPM(state.rpm);
    updateTelemetry();
  });

  throttleSlider.addEventListener('input', (e) => {
    state.throttle = Number(e.target.value);
    scene.setThrottle(state.throttle / 100);
    updateTelemetry();
  });

  // Action buttons
  document.getElementById('btn-focus').addEventListener('click', () => {
    scene.focusModule(state.selectedId);
  });
  document.getElementById('btn-reset').addEventListener('click', () => {
    state.activeView = 'orbit';
    updateViewButtons();
    scene.flyToPreset('orbit');
  });

  // View preset buttons
  const viewButtons = document.querySelectorAll('[data-view]');
  function updateViewButtons() {
    viewButtons.forEach((b) => {
      b.classList.toggle('is-active', b.dataset.view === state.activeView);
    });
  }
  viewButtons.forEach((b) => {
    b.addEventListener('click', () => {
      state.activeView = b.dataset.view;
      updateViewButtons();
      scene.flyToPreset(b.dataset.view);
    });
  });

  const btnOrbit = document.getElementById('btn-orbit');
  btnOrbit.addEventListener('click', () => {
    state.autoOrbit = !state.autoOrbit;
    btnOrbit.classList.toggle('is-active', state.autoOrbit);
    scene.setAutoOrbit(state.autoOrbit);
  });

  const btnSlow = document.getElementById('btn-slow');
  btnSlow.addEventListener('click', () => {
    state.slowMo = !state.slowMo;
    btnSlow.classList.toggle('is-active', state.slowMo);
    scene.setSlowMo(state.slowMo);
    updateTelemetry();
  });

  const btnCutaway = document.getElementById('btn-cutaway');
  btnCutaway.classList.add('is-active');
  btnCutaway.addEventListener('click', () => {
    state.cutaway = !state.cutaway;
    btnCutaway.classList.toggle('is-active', state.cutaway);
    scene.setCutaway(state.cutaway);
  });

  document.getElementById('btn-snap').addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `v8-x1-${state.explodeValue}pct.png`;
    link.href = scene.captureSnapshot();
    link.click();
  });

  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      applyExplode(state.exploded ? 0 : 100);
    } else if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
      state.rpm = Math.min(8200, state.rpm + 400);
      rpmSlider.value = String(state.rpm);
      scene.setRPM(state.rpm);
      updateTelemetry();
    } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
      state.rpm = Math.max(0, state.rpm - 400);
      rpmSlider.value = String(state.rpm);
      scene.setRPM(state.rpm);
      updateTelemetry();
    } else if (e.key === 'c' || e.key === 'C') {
      btnCutaway.click();
    } else if (e.key === 'm' || e.key === 'M') {
      btnSlow.click();
    } else if (e.key === 'r' || e.key === 'R') {
      state.activeView = 'orbit';
      updateViewButtons();
      scene.flyToPreset('orbit');
    }
  });

  // Draw live cylinder-pressure / firing pulse waveform (nod to CAP-3D)
  function drawWaveform(thetaRefDeg) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = fireCanvas.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width * dpr));
    const h = Math.max(40, Math.round(rect.height * dpr));
    if (fireCanvas.width !== w || fireCanvas.height !== h) {
      fireCanvas.width = w;
      fireCanvas.height = h;
    }
    fireCtx.clearRect(0, 0, w, h);

    // Subtle baseline grid
    fireCtx.strokeStyle = 'rgba(111, 223, 238, 0.12)';
    fireCtx.lineWidth = 1;
    fireCtx.beginPath();
    fireCtx.moveTo(0, h * 0.8);
    fireCtx.lineTo(w, h * 0.8);
    fireCtx.stroke();

    const fuel = getFuel();
    const ampScale = state.rpm <= 0 ? 0.02 : 0.25 + (state.throttle / 100) * 0.75;

    // 720° pressure pulse sum across all 8 cylinders
    fireCtx.beginPath();
    for (let px = 0; px <= w; px += 2) {
      const deg = (px / w) * 720;
      let val = 0;
      for (const f of FIRING_ORDER) {
        const d = (deg - f.fireDeg + 720) % 720;
        if (d < 90) {
          val += Math.exp(-d / 22) * Math.sin(Math.min(1, d / 10) * Math.PI * 0.5);
        }
      }
      const y = h * 0.82 - val * ampScale * (h * 0.64);
      if (px === 0) fireCtx.moveTo(px, y);
      else fireCtx.lineTo(px, y);
    }
    fireCtx.strokeStyle = fuel.color;
    fireCtx.lineWidth = 1.6 * dpr;
    fireCtx.stroke();

    // Moving cursor at current crank angle
    const cx = (thetaRefDeg / 720) * w;
    fireCtx.strokeStyle = 'rgba(230, 245, 247, 0.85)';
    fireCtx.lineWidth = 1.2 * dpr;
    fireCtx.beginPath();
    fireCtx.moveTo(cx, 0);
    fireCtx.lineTo(cx, h);
    fireCtx.stroke();
  }

  // Update 3D callout tags clamped safely between panels + collision-free relaxation
  function updateCallouts() {
    const show = state.explodeValue >= 22;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pts = scene.getCalloutProjections();

    const compact = vw <= 1180;
    const leftBound = (compact ? 268 : 318) + 66;
    const rightBound = vw - (compact ? 304 : 362) - 66;
    const topBound = 98;
    const botBound = vh - 166;

    const placed = [];
    for (const p of pts) {
      const el = calloutEls.get(p.id);
      const isSelected = p.id === state.selectedId;
      const inScreen =
        p.visible &&
        p.x > leftBound - 96 &&
        p.x < rightBound + 96 &&
        p.y > 74 &&
        p.y < vh - 118;

      const visible = inScreen && (show || isSelected);
      el.classList.toggle('is-hidden', !visible);
      if (!visible) continue;

      const tx = Math.max(leftBound, Math.min(rightBound, p.x));
      const ty = Math.max(topBound, Math.min(botBound, p.y));
      placed.push({
        el,
        ax: p.x,
        ay: p.y,
        tx,
        ty,
        w: 132,
        h: 22,
        isSelected,
      });
    }

    // Iterative vertical separation so tags never overlap each other
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i];
          const b = placed[j];
          const dx = Math.abs(a.tx - b.tx);
          const dy = a.ty - b.ty;
          const overlapX = (a.w + b.w) * 0.5 - dx;
          const overlapY = (a.h + b.h) * 0.5 + 4 - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            const push = overlapY * 0.52;
            const dir = dy >= 0 ? 1 : -1;
            a.ty = Math.max(topBound, Math.min(botBound, a.ty + dir * push));
            b.ty = Math.max(topBound, Math.min(botBound, b.ty - dir * push));
          }
        }
      }
    }

    calloutSvg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    const lines = [];
    for (const item of placed) {
      item.el.style.left = `${item.tx}px`;
      item.el.style.top = `${item.ty}px`;
      const moved = Math.hypot(item.tx - item.ax, item.ty - item.ay) > 4;
      if (moved) {
        lines.push(
          `<line x1="${item.ax.toFixed(1)}" y1="${item.ay.toFixed(1)}" x2="${item.tx.toFixed(1)}" y2="${item.ty.toFixed(1)}" stroke="rgba(108,242,255,0.34)" stroke-width="1"/>`
        );
      }
      lines.push(
        `<circle cx="${item.ax.toFixed(1)}" cy="${item.ay.toFixed(1)}" r="2.2" fill="${item.isSelected ? '#6cf2ff' : 'rgba(108,242,255,0.75)'}"/>`
      );
    }
    calloutSvg.innerHTML = lines.join('');
  }

  // Initial renders
  renderFilters();
  renderParts();
  renderModuleDetail();
  renderFuels();
  scene.setFuelProfile(getFuel());
  updateTelemetry();

  // Hide loading screen cleanly
  setTimeout(() => {
    document.getElementById('loader').classList.add('is-done');
  }, 680);

  // Main Animation Loop
  let lastT = performance.now();
  let fpsFrames = 0;
  let fpsTimer = 0;
  let lastActiveCyl = -1;

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    const { thetaRefDeg, activeCyl } = scene.update(dt);
    drawWaveform(thetaRefDeg);
    updateCallouts();

    if (activeCyl !== lastActiveCyl && state.rpm > 0) {
      lastActiveCyl = activeCyl;
      for (const [cylNum, el] of cylCells.entries()) {
        el.classList.toggle('is-firing', cylNum === activeCyl);
      }
    } else if (state.rpm === 0 && lastActiveCyl !== -1) {
      lastActiveCyl = -1;
      for (const [, el] of cylCells.entries()) el.classList.remove('is-firing');
    }

    fpsFrames++;
    fpsTimer += dt;
    if (fpsTimer >= 0.45) {
      fpsVal.textContent = `${Math.round(fpsFrames / fpsTimer)} FPS`;
      fpsFrames = 0;
      fpsTimer = 0;
    }
  }
  requestAnimationFrame(tick);
}

initUI();
