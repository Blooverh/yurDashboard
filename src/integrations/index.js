import { readIntegrationSettings } from '../integration-settings.js';
import { isGitHubConfigured } from './github.js';
import { isOpenCodeConfigured } from './opencode.js';
import { isOpenCodeChatConfigured } from './opencode-chat.js';
import { isTailscaleConfigured } from './tailscale.js';

// Registry of dashboard integrations exposed by GET /api/integrations.
// Each integration gets its own module in this folder as it is built.
function builtInIntegrations() {
  return [
    {
      id: 'tailscale',
      name: 'Tailscale Network',
      description: 'Live graph of your Tailscale network devices and their status.',
      status: isTailscaleConfigured() ? 'active' : 'needs-config',
    },
    {
      id: 'tech-news',
      name: 'Handpicked Tech News',
      description: 'Curated tech news stories from sources you choose.',
      status: 'planned',
    },
    {
      id: 'ai-articles',
      name: 'AI Tech Articles',
      description: 'AI-generated articles on tech topics you follow.',
      status: 'planned',
    },
    {
      id: 'opencode',
      name: 'OpenCode Info',
      description: 'Workspace details and available models from the OpenCode API.',
      status: isOpenCodeConfigured() ? 'active' : 'needs-config',
    },
    {
      id: 'github',
      name: 'GitHub Repos',
      description: 'Stats and recent activity for GitHub repositories you track.',
      status: isGitHubConfigured() ? 'active' : 'needs-config',
    },
    {
      id: 'chatbot',
      name: 'Chatbot',
      description: 'Temporary browser-only chats with OpenCode Go models.',
      status: isOpenCodeChatConfigured() ? 'active' : 'needs-config',
    },
    {
      id: 'projects',
      name: 'Projects',
      description: 'Showcase of your projects with website and public GitHub links.',
      status: isGitHubConfigured() ? 'active' : 'needs-config',
    },
  ];
}

export function listIntegrations() {
  const settings = readIntegrationSettings();
  const hidden = new Set(settings.hidden);
  return [
    ...builtInIntegrations().filter((integration) => !hidden.has(integration.id)),
    ...settings.custom,
  ];
}

export function listHiddenIntegrations() {
  const settings = readIntegrationSettings();
  const hidden = new Set(settings.hidden);
  return builtInIntegrations().filter((integration) => hidden.has(integration.id));
}
