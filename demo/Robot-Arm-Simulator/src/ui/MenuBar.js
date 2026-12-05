import { WorkspaceCardDefinitions } from './WorkspaceManager.js';

export class MenuBar {
  constructor(nav, manager) {
    this.nav = nav;
    this.manager = manager;
    this.cardManager = manager.cardManager;
    this.groups = new Map();
    this.cardManager.onVisibilityChange = () => this.syncCardChecks();
    this.build();
    document.addEventListener('pointerdown', (event) => { if (!this.nav.contains(event.target)) this.closeAll(); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.closeAll(); });
    this.syncCardChecks();
  }

  build() {
    this.addGroup('file', 'File', (menu) => {
      this.addAction(menu, 'Save current layout', () => this.cardManager.layoutManager.save());
      this.addAction(menu, 'Load saved layout', () => this.manager.loadLayout());
    });
    this.addGroup('view', 'View', (menu) => {
      this.addSection(menu, 'Workspace mode');
      for (const [mode, label] of [['operation', 'Operation mode'], ['debug', 'Debug mode'], ['monitor', 'Monitor mode'], ['minimal', 'Minimal mode']]) {
        this.addAction(menu, label, () => this.manager.workspace.setMode(mode));
      }
      this.addSection(menu, 'Quick visibility');
      this.addAction(menu, 'Show all cards', () => this.cardManager.showAll());
      this.addAction(menu, 'Hide all cards', () => this.cardManager.hideAll());
    });
    this.addGroup('workspace', 'Workspace', (menu) => {
      this.addAction(menu, 'Show all cards', () => this.cardManager.showAll());
      this.addAction(menu, 'Hide all cards', () => this.cardManager.hideAll());
      this.addAction(menu, 'Restore default layout', () => this.restoreDefault());
      this.addAction(menu, 'Save current layout', () => this.cardManager.layoutManager.save());
      this.addAction(menu, 'Load layout', () => this.manager.loadLayout());
      this.addSection(menu, 'Layout');
      for (const [layout, label] of [['default', 'Default layout'], ['control', 'Control layout'], ['debug', 'Debug layout'], ['minimal', 'Minimal layout']]) {
        this.addAction(menu, label, () => this.cardManager.layoutManager.apply(layout));
      }
      this.addSection(menu, 'Card list');
      const list = document.createElement('div'); list.className = 'menu-card-list';
      for (const [id, title] of WorkspaceCardDefinitions) {
        const label = document.createElement('label');
        label.className = 'menu-check-row';
        const input = document.createElement('input'); input.type = 'checkbox'; input.dataset.cardToggle = id;
        input.addEventListener('change', () => { this.cardManager.setVisible(id, input.checked); this.syncCardChecks(); });
        label.append(input, document.createTextNode(title)); list.append(label);
      }
      menu.append(list);
    });
    this.addGroup('robot', 'Robot', (menu) => {
      this.addAction(menu, 'Robot control', () => this.cardManager.toggleVisible('robotControl'));
      this.addAction(menu, 'Robot status', () => this.cardManager.toggleVisible('robotStatus'));
      this.addAction(menu, 'IK control', () => this.cardManager.toggleVisible('ikControl'));
      this.addAction(menu, 'Sensor monitor', () => this.cardManager.toggleVisible('sensors'));
      this.addAction(menu, 'Task manager', () => this.cardManager.toggleVisible('taskManager'));
      this.addAction(menu, 'Kinematics learning', () => this.cardManager.toggleVisible('learning'));
    });
    this.addGroup('scene', 'Scene', (menu) => {
      this.addSelect(menu, 'Workbench mode', 'menu-bench-mode', [['basic', 'Basic workbench'], ['industrial', 'Industrial workbench'], ['lab', 'Lab workbench'], ['blank', 'Blank workbench']], this.cardManager.benchMode,
        (value) => this.manager.applyBenchMode(value));
      this.addSelect(menu, 'Target mode', 'menu-target-mode', [['none', 'No targets'], ['single', 'Single target'], ['multiple', 'Multiple targets'], ['random', 'Random targets'], ['grabTask', 'Pick-and-place task']], this.cardManager.targetMode,
        (value) => this.manager.applyTargetMode(value));
      this.addAction(menu, 'Target settings…', () => this.cardManager.setVisible('targetSettings', true));
      this.addAction(menu, 'Workbench settings…', () => this.cardManager.setVisible('workbenchSettings', true));
    });
    this.addGroup('tools', 'Tools', (menu) => {
      this.addAction(menu, 'Communications monitor', () => this.cardManager.toggleVisible('communications'));
      this.addAction(menu, 'Data monitor', () => this.cardManager.toggleVisible('dataMonitor'));
      this.addAction(menu, 'Workbench settings', () => this.cardManager.toggleVisible('workbenchSettings'));
    });
    this.addGroup('settings', 'Settings', (menu) => {
      this.addAction(menu, 'Open workspace management card', () => this.cardManager.setVisible('workspaceSettings', true));
      this.addAction(menu, 'Open workbench settings card', () => this.cardManager.setVisible('workbenchSettings', true));
      this.addAction(menu, 'Open target settings card', () => this.cardManager.setVisible('targetSettings', true));
    });
  }

  addGroup(id, title, buildMenu) {
    const group = document.createElement('div'); group.className = 'menu-group'; group.dataset.menuGroup = id;
    const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'menu-trigger'; trigger.textContent = title;
    trigger.setAttribute('aria-haspopup', 'true'); trigger.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div'); menu.className = 'menu-popover'; menu.hidden = true; menu.setAttribute('role', 'menu');
    trigger.addEventListener('click', () => {
      const shouldOpen = menu.hidden; this.closeAll(); menu.hidden = !shouldOpen; trigger.setAttribute('aria-expanded', String(shouldOpen));
      if (shouldOpen) this.syncCardChecks();
    });
    buildMenu(menu); group.append(trigger, menu); this.nav.append(group); this.groups.set(id, { group, trigger, menu });
  }

  addAction(menu, title, action) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'menu-item'; button.textContent = title;
    button.setAttribute('role', 'menuitem'); button.addEventListener('click', () => { action(); this.closeAll(); this.syncCardChecks(); }); menu.append(button); return button;
  }

  addSection(menu, title) { const heading = document.createElement('div'); heading.className = 'menu-section-title'; heading.textContent = title; menu.append(heading); }

  addSelect(menu, labelText, id, options, value, onChange) {
    const row = document.createElement('label'); row.className = 'menu-select-row'; row.textContent = labelText;
    const select = document.createElement('select'); select.id = id;
    for (const [optionValue, label] of options) { const option = document.createElement('option'); option.value = optionValue; option.textContent = label; select.append(option); }
    select.value = value; select.addEventListener('change', () => { onChange(select.value); this.syncSceneSelects(); });
    row.append(select); menu.append(row);
  }

  restoreDefault() {
    const sceneBusy = this.manager.taskController?.running
      || this.manager.workbench.workpieces.some((part) => part.status === 'held');
    if (!sceneBusy) this.manager.applySceneModes('industrial', 'none', { quiet: true });
    else this.cardManager.showNotice('A pick-and-place task is running; the current scene was kept.');
    this.cardManager.layoutManager.restoreDefault();
    if (sceneBusy) {
      this.cardManager.benchMode = this.manager.workbench.benchMode;
      this.cardManager.targetMode = this.manager.workbench.targetMode;
    }
    this.manager.workspace.restoreMode('operation');
    this.syncSceneSelects();
    this.manager.syncWorkspaceSettings();
    this.syncSceneSelects();
    this.cardManager.saveSoon();
  }

  syncCardChecks() {
    for (const input of this.nav.querySelectorAll('[data-card-toggle]')) {
      const card = this.cardManager.cards.get(input.dataset.cardToggle);
      input.checked = Boolean(card && !card.element.hidden);
    }
    this.manager.syncWorkspaceSettings?.();
  }

  syncLayout(name) { this.nav.dataset.layout = name; }
  syncSceneSelects() {
    const bench = this.nav.querySelector('#menu-bench-mode'), target = this.nav.querySelector('#menu-target-mode');
    if (bench) bench.value = this.cardManager.benchMode;
    if (target) target.value = this.cardManager.targetMode;
  }

  closeAll() { for (const { menu, trigger } of this.groups.values()) { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); } }
}
