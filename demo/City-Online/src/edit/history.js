// Undo/redo command stack. Commands are { label, undo(), redo() } — the
// editor builds them around CityModel mutations so both directions share the
// same code path.

export function createHistory({ limit = 100 } = {}) {
  const undoStack = [];
  const redoStack = [];
  const listeners = [];

  function notify() {
    for (const fn of listeners) fn(canUndo(), canRedo());
  }

  function push(command) {
    undoStack.push(command);
    if (undoStack.length > limit) undoStack.shift();
    redoStack.length = 0;
    notify();
  }

  function undo() {
    const cmd = undoStack.pop();
    if (!cmd) return null;
    cmd.undo();
    redoStack.push(cmd);
    notify();
    return cmd;
  }

  function redo() {
    const cmd = redoStack.pop();
    if (!cmd) return null;
    cmd.redo();
    undoStack.push(cmd);
    notify();
    return cmd;
  }

  function clear() {
    undoStack.length = 0;
    redoStack.length = 0;
    notify();
  }

  function canUndo() {
    return undoStack.length > 0;
  }
  function canRedo() {
    return redoStack.length > 0;
  }
  function onStateChange(fn) {
    listeners.push(fn);
  }

  return { push, undo, redo, clear, canUndo, canRedo, onStateChange };
}
