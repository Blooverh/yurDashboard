import { live } from './live.js';
import { initClocks } from './widgets/clocks.js';
import { initIntegrations } from './widgets/integrations.js';
import { initServerStatus } from './widgets/server-status.js';
import { initTailscale } from './widgets/tailscale.js';
import { initOpenCodeInfo } from './widgets/opencode-info.js';
import { initOpenCodeAgents } from './widgets/opencode-agents.js';
import { initTailnetLinks } from './widgets/tailnet-links.js';
import { initChat } from './widgets/chat.js';
import { initGitHub } from './widgets/github.js';
import { initQuickLinks } from './widgets/quick-links.js';
import { initWidgetOrder } from './widget-order.js';
import { initPalette } from './palette.js';

const connectionLabel = document.getElementById('connection-label');

function setConnectionState(state) {
  document.documentElement.dataset.connection = state;
  connectionLabel.textContent = state === 'live' ? 'Live' : 'Reconnecting…';
}

live.addEventListener('open', () => setConnectionState('live'));
live.addEventListener('error', () => setConnectionState('reconnecting'));

initPalette();
initWidgetOrder();
initClocks();
initQuickLinks();
initServerStatus();
initIntegrations();
initTailscale();
initOpenCodeAgents();
initOpenCodeInfo();
initTailnetLinks();
initChat();
initGitHub();
