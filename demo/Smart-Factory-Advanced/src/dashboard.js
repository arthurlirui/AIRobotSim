// Dashboard overlay — production KPIs, per-cell telemetry cards and the
// active-alarm feed, refreshed from sim state at a fixed HUD rate.
const STATE_CLASSES = { FAULT: 'is-fault', IDLE: 'is-idle', STARTING: 'is-idle' };

export function createDashboard(root) {
  const el = {
    mode: root.getElementById('plant-mode'),
    produced: root.getElementById('kpi-produced'),
    shipped: root.getElementById('kpi-shipped'),
    rate: root.getElementById('kpi-rate'),
    cycle: root.getElementById('kpi-cycle'),
    oee: root.getElementById('kpi-oee'),
    agv: root.getElementById('kpi-agv'),
    alarmList: root.getElementById('alarm-list'),
    alarmEmpty: root.getElementById('alarm-empty'),
    cellCards: root.getElementById('cell-cards'),
  };

  const cards = new Map();

  function ensureCellCard(cell) {
    if (cards.has(cell.name)) return cards.get(cell.name);
    const card = document.createElement('div');
    card.className = 'cell-card';
    card.innerHTML = `
      <div class="cell-head">
        <span class="cell-name">${cell.name}</span>
        <span class="cell-state">IDLE</span>
      </div>
      <div class="cell-rows"></div>
      <div class="cell-meta"><span>IK <b class="ik-info">--</b></span><span>CYCLES <b class="cycle-count">0</b></span></div>
    `;
    el.cellCards.appendChild(card);
    const entry = {
      root: card,
      state: card.querySelector('.cell-state'),
      rows: card.querySelector('.cell-rows'),
      ik: card.querySelector('.ik-info'),
      cycles: card.querySelector('.cycle-count'),
    };
    cards.set(cell.name, entry);
    return entry;
  }

  function formatClock(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  return {
    addAlarm(alarm) {
      const item = document.createElement('div');
      item.className = 'alarm-item';
      item.dataset.alarmId = alarm.id;
      item.innerHTML = `<span class="alarm-time">${formatClock(alarm.time)}</span><span>${alarm.text}</span>`;
      el.alarmList.appendChild(item);
      el.alarmEmpty.style.display = 'none';
    },
    clearAlarm(id) {
      const item = el.alarmList.querySelector(`[data-alarm-id="${id}"]`);
      if (item) item.remove();
      if (!el.alarmList.querySelector('.alarm-item')) el.alarmEmpty.style.display = '';
    },
    update(state) {
      const { cells, produced, shipped, simTime, faulted, agvs } = state;

      el.produced.textContent = String(produced);
      el.shipped.textContent = String(shipped);
      el.rate.textContent = (produced / Math.max(simTime / 60, 1 / 60)).toFixed(1);

      const cycleTimes = cells.filter((c) => c.lastCycleTime > 0).map((c) => c.lastCycleTime);
      el.cycle.textContent = cycleTimes.length
        ? `${(cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length).toFixed(1)}s`
        : '—';

      // OEE-style availability: fraction of scheduled time no cell was faulted.
      const availability = state.faultTime != null ? Math.max(0, 1 - state.faultTime / Math.max(simTime, 1)) : 1;
      el.oee.textContent = `${Math.round(availability * 100)}%`;
      el.agv.textContent = String(agvs.filter((a) => a.state !== 'RETIRED').length);

      el.mode.textContent = faulted ? 'FAULT' : 'RUNNING';
      el.mode.classList.toggle('has-fault', faulted);

      for (const cell of cells) {
        const card = ensureCellCard(cell);
        card.state.textContent = cell.state;
        card.state.className = `cell-state ${STATE_CLASSES[cell.state] || ''}`;

        const angles = cell.robot.jointAngles;
        card.rows.innerHTML = angles
          .map((a, i) => `<span>J${i + 1} <b>${a.toFixed(0)}°</b></span>`)
          .join('')
          + `<span>GRIP <b>${cell.gripperOpen ? 'OPEN' : 'HOLD'}</b></span>`
          + `<span>HELD <b>${cell.heldCrate ? '1' : '0'}</b></span>`
          + `<span>QUEUE <b>${cell.crates.length}</b></span>`;

        const worst = cell.ikStats.reduce((max, s) => (s.positionError > max.positionError ? s : max), cell.ikStats[0]);
        if (worst) {
          card.ik.textContent = `${worst.iterations} it · ${(worst.positionError * 1000).toFixed(1)} mm`;
        }
        card.cycles.textContent = String(cell.cycles);
      }
    },
  };
}
