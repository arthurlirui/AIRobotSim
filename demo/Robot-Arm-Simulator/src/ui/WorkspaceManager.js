import { CardManager } from './CardManager.js';
import { Workspace } from './Workspace.js';
import { MenuBar } from './MenuBar.js';
import { emitWorkspaceEvent } from '../events.js';

export const WorkspaceCardDefinitions = [
  ['robotControl', 'Robot Control'], ['robotStatus', 'Robot Status'], ['ikControl', 'IK Control'],
  ['sensors', 'Sensor Monitor'], ['taskManager', 'Task Manager'], ['targetSettings', 'Target Settings'],
  ['workbenchSettings', 'Workbench Settings'], ['workspaceSettings', 'Workspace Manager'],
  ['communications', 'Communications Monitor'], ['dataMonitor', 'Data Monitor'], ['learning', 'Kinematics Learning'],
];
const CARD_DEFS = WorkspaceCardDefinitions;

export class WorkspaceManager {
  constructor({ layer, workbench, scene }) {
    this.layer = layer;
    this.workbench = workbench;
    this.scene = scene;
    this.cardManager = new CardManager(layer);
    this.makeTaskCard();
    this.makeSettingsCards();
    this.makeMonitorCards();
    this.makeLearningCard();
    this.makeWorkspaceSettingsCard();
    this.cardManager.clampAll();
    this.workspace = new Workspace(this.cardManager);
    this.menuBar = new MenuBar(document.getElementById('workspace-menu-bar'), this);
    this.workspace.onModeChange = () => this.menuBar?.syncCardChecks();
    this.cardManager.layoutManager.onChange = (name) => this.menuBar?.syncLayout(name);
    this.bindSettings();
    if (!this.cardManager.layoutManager.loadCurrent()) {
      this.cardManager.layoutManager.restoreDefault();
    }
    this.workspace.restoreMode(this.cardManager.workspaceMode);
    this.applySceneModes(this.cardManager.benchMode, this.cardManager.targetMode, { quiet: true });
    this.syncCardChecks();
    this.menuBar.syncSceneSelects();
    emitWorkspaceEvent('Workspace ready');
  }

  makeTaskCard() {
    const card = this.createCard('taskManager', 'Task Manager', 'PICK & PLACE', 'Automatic Pick & Place');
    card.open = true;
    card.innerHTML += '<div class="task-control-body"><div class="task-buttons">'
      + '<button id="spawn-workpieces" type="button">Spawn random</button>'
      + '<button id="start-pick-place" class="task-start-button" type="button">Start picking</button>'
      + '<button id="stop-pick-place" class="task-stop-button" type="button" disabled>Stop</button></div>'
      + '<button id="release-held-part" class="task-recovery-button" type="button" disabled>Place held workpiece safely</button>'
      + '<div class="task-log-heading"><span>Task log</span><span>Vision · Motion · Gripper</span></div>'
      + '<ol id="task-log" class="task-log" aria-live="polite" aria-relevant="additions"></ol></div>';
    const taskState = document.createElement('span');
    taskState.id = 'task-state';
    taskState.className = 'task-state';
    taskState.dataset.state = 'idle';
    taskState.textContent = 'IDLE';
    card.querySelector(':scope > summary').append(taskState);
    this.cardManager.register(card);
  }

  makeSettingsCards() {
    const targets = this.createCard('targetSettings', 'Target Settings', 'SCENE OBJECTS', 'Target Settings');
    targets.innerHTML += '<div class="settings-form">'
      + '<label>Target type<select id="target-object-type"><option value="cube">Cube</option><option value="sphere">Sphere</option><option value="cylinder">Cylinder</option><option value="custom">Custom (workpiece)</option></select></label>'
      + '<label>Count<select id="target-object-count"><option>1</option><option selected>5</option><option>10</option><option>20</option></select></label>'
      + '<label>Color<input id="target-object-color" type="color" value="#ed9c49" /></label>'
      + '<fieldset class="position-fields"><legend>Position · meters</legend><label>X<input id="target-position-x" type="number" value="2.35" step="0.05" /></label><label>Y<input id="target-position-y" type="number" value="1.02" step="0.01" /></label><label>Z<input id="target-position-z" type="number" value="-0.20" step="0.05" /></label></fieldset>'
      + '<label class="toggle-row"><input id="target-object-grabbable" type="checkbox" checked />Allow automatic picking</label>'
      + '<label class="toggle-row"><input id="target-object-random" type="checkbox" />Random position and color</label>'
      + '<div class="settings-actions"><button id="create-target-objects" type="button">Create targets</button><button id="random-target-objects" type="button">Randomize</button><button id="clear-target-objects" type="button">Clear targets</button></div>'
      + '<p id="target-object-status" class="settings-note" role="status">No targets in the current scene.</p></div>';
    this.cardManager.register(targets);

    const bench = this.createCard('workbenchSettings', 'Workbench Settings', 'WORKCELL CONFIG', 'Workbench Settings');
    bench.innerHTML += '<div class="settings-form">'
      + '<label>Workbench type<select id="bench-type"><option value="basic">Basic workbench</option><option value="industrial" selected>Industrial workbench</option><option value="lab">Lab workbench</option><option value="blank">Blank workbench</option></select></label>'
      + '<fieldset class="position-fields"><legend>Workbench size</legend><label>Width<input id="bench-width" type="number" value="3.8" min="1" max="8" step="0.1" /></label><label>Depth<input id="bench-depth" type="number" value="2.6" min="1" max="6" step="0.1" /></label></fieldset>'
      + '<label class="toggle-row"><input id="show-grid" type="checkbox" checked />Show grid</label>'
      + '<label class="toggle-row"><input id="show-axes" type="checkbox" checked />Show axes</label>'
      + '<label class="toggle-row"><input id="show-collision" type="checkbox" />Show collision helpers</label>'
      + '<label class="toggle-row"><input id="show-ground" type="checkbox" checked />Show ground</label>'
      + '<p class="settings-note">A blank workbench hides all workbench objects; the ground, grid and robot arm are controlled independently.</p></div>';
    this.cardManager.register(bench);
  }

  makeMonitorCards() {
    const communications = this.createCard('communications', 'Communications Monitor', 'LOCAL EVENT MONITOR', 'Workbench Events');
    communications.innerHTML += '<p class="monitor-disclaimer">Local simulator event stream · not connected to real controllers</p><ol id="workspace-event-log" class="event-log" aria-live="polite"></ol>';
    this.cardManager.register(communications);
    const data = this.createCard('dataMonitor', 'Data Monitor', 'LIVE TELEMETRY', 'Data Monitor');
    data.innerHTML += '<div class="data-monitor-grid"><div><span>Joint angles</span><output id="data-joints">--</output></div>'
      + '<div><span>Tool position</span><output id="data-pose">--</output></div><div><span>Task state</span><output id="data-task-state">IDLE</output></div>'
      + '<div><span>Current targets</span><output id="data-workpieces">0</output></div></div><p class="settings-note">Refreshed every 250 ms</p>';
    this.cardManager.register(data);
  }

  makeLearningCard() {
    const card = this.createCard('learning', 'Kinematics Learning', 'KINEMATICS LEARNING', 'Kinematics Learning');
    card.innerHTML += '<div class="learn-tabs" role="tablist">'
      + '<button id="learn-mode-fk" class="is-active" type="button" role="tab" aria-selected="true">Forward Kinematics FK</button>'
      + '<button id="learn-mode-ik" type="button" role="tab" aria-selected="false">Inverse Kinematics IK</button></div>'
      + '<div id="learn-fk-body" class="learn-body">'
      + '<p class="learn-intro">From base to tool, 13 translation/rotation matrices multiply in order: T = A₁·A₂·…·A₁₃; the end-effector pose is T applied to the origin. Click any step to inspect its accumulated matrix.</p>'
      + '<div class="learn-fk-layout"><ol id="learn-fk-steps" class="learn-steps"></ol>'
      + '<div class="learn-fk-detail"><div id="learn-fk-step-title" class="learn-step-title">—</div>'
      + '<div id="learn-fk-transform" class="learn-step-transform">—</div>'
      + '<div id="learn-fk-matrix" class="learn-matrix"></div>'
      + '<div id="learn-fk-origin" class="learn-origin">—</div></div></div>'
      + '<div class="learn-controls"><button id="learn-fk-prev" type="button">Previous</button>'
      + '<button id="learn-fk-next" type="button">Next</button>'
      + '<button id="learn-fk-play" type="button">Autoplay</button></div>'
      + '<p class="learn-hint">Drag the joint sliders during the tour — the coordinate frames and skeleton update live.</p></div>'
      + '<div id="learn-ik-body" class="learn-body" hidden>'
      + '<p class="learn-intro">Damped least squares: each iteration computes the Jacobian J, solves (JᵀJ + λ²I)·Δθ = Jᵀ·e to update joint angles, projects them back onto joint limits, and repeats until the target is reached.</p>'
      + '<div class="learn-target-grid">'
      + '<label>X<input id="learn-target-x" type="number" step="0.05" value="2.80" inputmode="decimal" /></label>'
      + '<label>Y<input id="learn-target-y" type="number" step="0.05" value="1.90" inputmode="decimal" /></label>'
      + '<label>Z<input id="learn-target-z" type="number" step="0.05" value="0.20" inputmode="decimal" /></label>'
      + '<label>RX<input id="learn-target-rx" type="number" step="5" value="0" inputmode="decimal" /></label>'
      + '<label>RY<input id="learn-target-ry" type="number" step="5" value="0" inputmode="decimal" /></label>'
      + '<label>RZ<input id="learn-target-rz" type="number" step="5" value="-90" inputmode="decimal" /></label></div>'
      + '<div class="learn-controls"><button id="learn-from-current" type="button">Read current tool</button>'
      + '<button id="learn-from-marker" type="button">Read target ball</button></div>'
      + '<div class="learn-controls"><button id="learn-ik-start" class="learn-primary" type="button">Start iterating</button>'
      + '<button id="learn-ik-step" type="button">Single step</button>'
      + '<button id="learn-ik-reset" type="button">Reset</button>'
      + '<button id="learn-ik-solve" type="button">Solve directly</button>'
      + '<label class="learn-speed">Speed<select id="learn-ik-speed"><option value="2">2 /s</option><option value="4" selected>4 /s</option><option value="8">8 /s</option><option value="16">16 /s</option></select></label></div>'
      + '<div id="learn-ik-status" class="learn-status" data-state="idle" role="status" aria-live="polite">Enter a target pose, then start the iteration demo.</div>'
      + '<canvas id="learn-ik-chart" width="304" height="132" aria-label="Inverse kinematics convergence curve"></canvas>'
      + '<p class="learn-hint">Iterations drive the robot joints directly; dragging a slider pauses the demo.</p></div>';
    this.cardManager.register(card);
  }

  makeWorkspaceSettingsCard() {
    const card = this.createCard('workspaceSettings', 'Workspace Manager', 'WORKSPACE MANAGER', 'Workspace Settings');
    const list = CARD_DEFS.map(([id, title]) => '<label class="toggle-row"><input type="checkbox" data-workspace-card="' + id + '" />' + title + '</label>').join('');
    card.innerHTML += '<div class="settings-form"><div class="workspace-card-list">' + list + '</div>'
      + '<div class="settings-actions"><button id="workspace-restore" type="button">Restore defaults</button><button id="workspace-save" type="button">Save layout</button></div>'
      + '<label>Workspace mode<select id="workspace-mode"><option value="operation">Operation</option><option value="debug">Debug</option><option value="monitor">Monitor</option><option value="minimal">Minimal</option></select></label></div>';
    this.cardManager.register(card);
    for (const input of this.layer.querySelectorAll('[data-workspace-card]')) input.addEventListener('change', () => this.cardManager.setVisible(input.dataset.workspaceCard, input.checked));
    document.getElementById('workspace-restore').addEventListener('click', () => this.menuBar.restoreDefault());
    document.getElementById('workspace-save').addEventListener('click', () => this.cardManager.layoutManager.save());
    document.getElementById('workspace-mode').addEventListener('change', (event) => this.workspace.setMode(event.target.value));
  }

  setTaskController(controller) {
    this.taskController = controller;
    this.taskController?.updateControls();
  }

  loadLayout() {
    const sceneBusy = this.taskController?.running
      || this.workbench.workpieces.some((part) => part.status === 'held');
    const currentBenchMode = this.workbench.benchMode;
    const currentTargetMode = this.workbench.targetMode;
    const loaded = this.cardManager.layoutManager.load();
    this.workspace.restoreMode(this.cardManager.workspaceMode);
    if (sceneBusy) {
      this.cardManager.benchMode = currentBenchMode;
      this.cardManager.targetMode = currentTargetMode;
      this.applyBenchMode(currentBenchMode, { quiet: true });
      this.cardManager.showNotice('Task running or workpiece held; the current scene mode was kept.');
    } else {
      this.applySceneModes(this.cardManager.benchMode, this.cardManager.targetMode, { quiet: true });
    }
    this.syncCardChecks();
    this.syncWorkspaceSettings();
    this.menuBar.syncSceneSelects();
    return loaded;
  }

  createCard(id, title, eyebrow, heading) {
    const card = document.createElement('details');
    card.dataset.cardId = id;
    card.dataset.cardTitle = title;
    card.setAttribute('aria-label', title);
    card.open = false;
    const summary = document.createElement('summary');
    summary.className = 'panel-summary';
    summary.innerHTML = '<div><span class="card-label">' + eyebrow + '</span><h2>' + heading + '</h2></div>';
    card.append(summary);
    this.layer.append(card);
    return card;
  }

  bindSettings() {
    const byId = (id) => document.getElementById(id);
    byId('create-target-objects').addEventListener('click', () => this.createTargets(false));
    byId('random-target-objects').addEventListener('click', () => this.createTargets(true));
    byId('clear-target-objects').addEventListener('click', () => this.clearTargets());
    byId('bench-type').addEventListener('change', (event) => this.applyBenchMode(event.target.value));
    byId('show-grid').addEventListener('change', (event) => this.setSceneObject('World Grid', event.target.checked));
    byId('show-axes').addEventListener('change', (event) => this.setSceneObject('World Axes', event.target.checked));
    byId('show-ground').addEventListener('change', (event) => this.setSceneObject('Ground', event.target.checked));
    byId('show-collision').addEventListener('change', (event) => this.workbench.setCollisionHelpers(event.target.checked));
    byId('bench-width').addEventListener('change', (event) => this.workbench.setDimensions(Number(event.target.value), Number(byId('bench-depth').value)));
    byId('bench-depth').addEventListener('change', (event) => this.workbench.setDimensions(Number(byId('bench-width').value), Number(event.target.value)));
  }

  createTargets(forceRandom) {
    if (this.taskController?.running || this.workbench.workpieces.some((part) => part.status === 'held')) {
      document.getElementById('target-object-status').textContent = 'Stop the task and place any held workpiece safely before changing targets.';
      return;
    }
    try {
      const random = forceRandom || document.getElementById('target-object-random').checked;
      const count = Number(document.getElementById('target-object-count').value);
      const typeValue = document.getElementById('target-object-type').value;
      const type = typeValue === 'custom' ? 'workpiece' : typeValue;
      const color = document.getElementById('target-object-color').value;
      const position = { x: Number(document.getElementById('target-position-x').value), y: Number(document.getElementById('target-position-y').value), z: Number(document.getElementById('target-position-z').value) };
      const grabbable = document.getElementById('target-object-grabbable').checked;
      const made = this.workbench.spawnConfiguredWorkpieces({ type, count, color, random, position, grabbable });
      this.cardManager.targetMode = count === 1 ? 'single' : (random ? 'random' : 'multiple');
      this.workbench.targetMode = this.cardManager.targetMode;
      this.menuBar?.syncSceneSelects();
      this.workbench.placementGroup.visible = false;
      this.taskController?.updateControls();
      document.getElementById('target-object-status').textContent = `Created ${made} target${made === 1 ? '' : 's'}.`;
      this.cardManager.saveSoon();
      emitWorkspaceEvent(`Created ${made}${random ? ' random' : ''} target${made === 1 ? '' : 's'}`);
    } catch (error) { document.getElementById('target-object-status').textContent = error.message || 'Failed to create targets.'; }
  }

  clearTargets() {
    if (this.taskController?.running || this.workbench.workpieces.some((part) => part.status === 'held')) {
      document.getElementById('target-object-status').textContent = 'Stop the task and place any held workpiece safely before clearing targets.';
      return;
    }
    try {
      this.workbench.clearWorkpieces();
      this.workbench.targetMode = 'none';
      this.workbench.placementGroup.visible = false;
      this.taskController?.updateControls();
      this.cardManager.targetMode = 'none';
      this.menuBar?.syncSceneSelects();
      document.getElementById('target-object-status').textContent = 'No targets in the current scene.';
      this.cardManager.saveSoon();
      emitWorkspaceEvent('Cleared scene targets');
    } catch (error) { document.getElementById('target-object-status').textContent = error.message || 'Failed to clear targets.'; }
  }

  applySceneModes(benchMode, targetMode, { quiet = false } = {}) {
    this.applyBenchMode(benchMode, { quiet: true });
    this.applyTargetMode(targetMode, { quiet: true });
    if (!quiet) { this.cardManager.saveSoon(); emitWorkspaceEvent(`Scene modes: ${benchMode} / ${targetMode}`); }
  }

  applyBenchMode(mode, { quiet = false } = {}) {
    this.cardManager.benchMode = mode;
    this.workbench.setBenchMode(mode);
    if (document.getElementById('bench-type')) document.getElementById('bench-type').value = mode;
    this.menuBar?.syncSceneSelects();
    if (!quiet) { this.cardManager.saveSoon(); emitWorkspaceEvent(`Workbench type: ${mode}`); }
  }

  applyTargetMode(mode, { quiet = false } = {}) {
    if (this.taskController?.running || this.workbench.workpieces.some((part) => part.status === 'held')) {
      this.cardManager.showNotice('Stop the task and place any held workpiece safely before switching target modes.');
      this.menuBar?.syncSceneSelects();
      return false;
    }
    this.cardManager.targetMode = mode;
    this.workbench.setTargetMode(mode);
    this.menuBar?.syncSceneSelects();
    this.taskController?.updateControls();
    if (document.getElementById('target-object-status')) {
      document.getElementById('target-object-status').textContent = this.workbench.workpieces.length
        ? `${this.workbench.workpieces.length} target${this.workbench.workpieces.length === 1 ? '' : 's'} in the scene.` : 'No targets in the current scene.';
    }
    if (!quiet) { this.cardManager.saveSoon(); emitWorkspaceEvent(`Target mode: ${mode}`); }
    return true;
  }

  syncWorkspaceSettings() {
    for (const input of document.querySelectorAll('[data-workspace-card]')) {
      const card = this.cardManager.cards.get(input.dataset.workspaceCard);
      input.checked = Boolean(card && !card.element.hidden);
    }
    const mode = document.getElementById('workspace-mode');
    if (mode) mode.value = this.workspace.mode;
  }

  setSceneObject(name, visible) { const object = this.scene.getObjectByName(name); if (object) object.visible = visible; }
  syncCardChecks() { this.menuBar?.syncCardChecks(); }
}
