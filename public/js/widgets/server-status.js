const serverStatus = document.getElementById('server-status');

async function checkServer() {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    serverStatus.textContent = 'Server online';
  } catch {
    serverStatus.textContent = 'Server offline';
  }
}

export function initServerStatus() {
  checkServer();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkServer();
    }
  });
}
