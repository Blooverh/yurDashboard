// Shared SSE connection for live updates and dev hot reload.
export const live = new EventSource('/api/events');

live.addEventListener('reload', () => {
  window.location.reload();
});

// Subscribe to a named SSE event; JSON payloads are parsed before calling handler.
export function onLive(eventName, handler) {
  live.addEventListener(eventName, (event) => {
    let data = event.data;
    try {
      data = JSON.parse(event.data);
    } catch {
      // Keep the raw string when the payload is not JSON.
    }
    handler(data, event);
  });
}
