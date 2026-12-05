// Workspace event bus. MonitorCards subscribes to these events to populate the
// event log; controllers emit them on state changes.

const listeners = new Set();

export function onWorkspaceEvent(handler) {
  listeners.add(handler);
  return () => listeners.delete(handler);
}

export function emitWorkspaceEvent(event) {
  for (const handler of listeners) {
    try {
      handler(event);
    } catch (error) {
      console.error('workspace event handler failed:', error);
    }
  }
}
