import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  addGitHubRepo,
  readGitHubRepos,
  removeGitHubRepo,
  reorderGitHubRepos,
} from '../github-repos.js';
import { fetchGitHubRepos, isGitHubConfigured } from '../integrations/github.js';
import {
  addCustomIntegration,
  removeIntegrationEntry,
  restoreIntegrationEntry,
} from '../integration-settings.js';
import { listHiddenIntegrations, listIntegrations } from '../integrations/index.js';
import { fetchOpenCodeInfo, isOpenCodeConfigured } from '../integrations/opencode.js';
import { fetchOpenCodeAgents, setOpenCodeAgentProject } from '../integrations/opencode-agents.js';
import { fetchOpenCodeLocalInfo } from '../integrations/opencode-info.js';
import { fetchOpenCodeUsage, isOpenCodeUsageConfigured } from '../integrations/opencode-usage.js';
import {
  fetchOpenCodeGoModels,
  isOpenCodeChatConfigured,
  isValidChatSessionId,
  normalizeChatMessages,
  readChatError,
  requestOpenCodeGoChat,
} from '../integrations/opencode-chat.js';
import { fetchQuickLinkIcon } from '../quick-link-icon.js';
import {
  addQuickLink,
  readQuickLinks,
  removeQuickLink,
} from '../quick-links.js';
import {
  fetchTailscaleDevices,
  isTailscaleConfigured,
  renameTailscaleDevice,
} from '../integrations/tailscale.js';
import { subscribe } from '../live.js';
import { addTailnetLink, readTailnetLinks } from '../tailnet-links.js';

function integrationErrorStatus(error) {
  if (error.code === 'UPSTREAM_UNREACHABLE') return 504;
  if (error.code === 'UPSTREAM_ERROR') {
    if (error.upstreamStatus === 400) return 400;
    if (error.upstreamStatus === 404) return 404;
    return 502;
  }
  return 500;
}

export function apiRouter() {
  const router = Router();

  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      name: 'YurDashboard',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/integrations', (req, res) => {
    res.json({ integrations: listIntegrations(), hidden: listHiddenIntegrations() });
  });

  router.post('/integrations', (req, res) => {
    try {
      const { integration } = addCustomIntegration(req.body);
      res.status(201).json({
        integration,
        integrations: listIntegrations(),
        hidden: listHiddenIntegrations(),
      });
    } catch (error) {
      if (error.code === 'INVALID_NAME') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      console.error(`[integrations] could not add integration: ${error.message}`);
      res.status(500).json({ error: 'Could not add integration', code: 'SAVE_FAILED' });
    }
  });

  router.post('/integrations/restore', (req, res) => {
    try {
      const { id } = restoreIntegrationEntry(req.body?.id);
      res.json({
        id,
        integrations: listIntegrations(),
        hidden: listHiddenIntegrations(),
      });
    } catch (error) {
      if (error.code === 'INVALID_ID') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'NOT_FOUND') {
        return res.status(404).json({ error: error.message, code: error.code });
      }
      console.error(`[integrations] could not restore integration: ${error.message}`);
      res.status(500).json({ error: 'Could not restore integration', code: 'SAVE_FAILED' });
    }
  });

  router.delete('/integrations/:id', (req, res) => {
    try {
      const result = removeIntegrationEntry(req.params.id);
      res.json({
        kind: result.kind,
        id: req.params.id,
        integrations: listIntegrations(),
        hidden: listHiddenIntegrations(),
      });
    } catch (error) {
      if (error.code === 'INVALID_ID') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      console.error(`[integrations] could not remove integration: ${error.message}`);
      res.status(500).json({ error: 'Could not remove integration', code: 'SAVE_FAILED' });
    }
  });

  router.get('/tailnet-links', (req, res) => {
    res.json({ links: readTailnetLinks() });
  });

  router.post('/tailnet-links', (req, res) => {
    try {
      const { link, links } = addTailnetLink(req.body);
      res.status(201).json({ link, links });
    } catch (error) {
      if (error.code === 'INVALID_LINK') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'DUPLICATE_URL') {
        return res.status(409).json({ error: error.message, code: error.code });
      }
      console.error(`[tailnet-links] could not save link: ${error.message}`);
      res.status(500).json({ error: 'Could not save link', code: 'SAVE_FAILED' });
    }
  });

  router.get('/quick-links', (req, res) => {
    res.json({ links: readQuickLinks() });
  });

  router.post('/quick-links', (req, res) => {
    try {
      const { link, links } = addQuickLink(req.body);
      res.status(201).json({ link, links });
    } catch (error) {
      if (error.code === 'INVALID_LINK') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'DUPLICATE_URL') {
        return res.status(409).json({ error: error.message, code: error.code });
      }
      console.error(`[quick-links] could not save link: ${error.message}`);
      res.status(500).json({ error: 'Could not save quick link', code: 'SAVE_FAILED' });
    }
  });

  router.delete('/quick-links', (req, res) => {
    try {
      const { link, links } = removeQuickLink(req.body?.url);
      res.json({ link, links });
    } catch (error) {
      if (error.code === 'INVALID_LINK') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'NOT_FOUND') {
        return res.status(404).json({ error: error.message, code: error.code });
      }
      console.error(`[quick-links] could not remove link: ${error.message}`);
      res.status(500).json({ error: 'Could not remove quick link', code: 'SAVE_FAILED' });
    }
  });

  router.get('/quick-links/icon', async (req, res) => {
    const url = typeof req.query.url === 'string' ? req.query.url : '';
    if (!url) {
      return res.status(400).json({ error: 'Missing url parameter' });
    }

    try {
      const icon = await fetchQuickLinkIcon(url);
      if (!icon) {
        return res.status(404).end();
      }
      res.set('Content-Type', icon.contentType);
      res.set('Cache-Control', 'public, max-age=86400');
      res.set('X-Content-Type-Options', 'nosniff');
      res.send(icon.body);
    } catch (error) {
      if (error.code === 'INVALID_URL') {
        return res.status(400).json({ error: error.message });
      }
      console.warn(`[quick-links] icon fetch failed: ${error.message}`);
      res.status(502).end();
    }
  });

  router.get('/github-repos', (req, res) => {
    res.json({ repos: readGitHubRepos() });
  });

  router.post('/github-repos', (req, res) => {
    try {
      const { repo, repos } = addGitHubRepo(req.body);
      res.status(201).json({ repo, repos });
    } catch (error) {
      if (error.code === 'INVALID_REPO') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'DUPLICATE_REPO') {
        return res.status(409).json({ error: error.message, code: error.code });
      }
      console.error(`[github-repos] could not save repo: ${error.message}`);
      res.status(500).json({ error: 'Could not save repository', code: 'SAVE_FAILED' });
    }
  });

  router.put('/github-repos/order', (req, res) => {
    try {
      const { repos } = reorderGitHubRepos(req.body?.repos);
      res.json({ repos });
    } catch (error) {
      if (error.code === 'INVALID_ORDER' || error.code === 'INVALID_REPO') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      console.error(`[github-repos] could not reorder repos: ${error.message}`);
      res.status(500).json({ error: 'Could not save repository order', code: 'SAVE_FAILED' });
    }
  });

  router.delete('/github-repos/:owner/:name', (req, res) => {
    try {
      const { repo, repos } = removeGitHubRepo(`${req.params.owner}/${req.params.name}`);
      res.json({ repo, repos });
    } catch (error) {
      if (error.code === 'INVALID_REPO') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      if (error.code === 'NOT_FOUND') {
        return res.status(404).json({ error: error.message, code: error.code });
      }
      console.error(`[github-repos] could not remove repo: ${error.message}`);
      res.status(500).json({ error: 'Could not remove repository', code: 'SAVE_FAILED' });
    }
  });

  router.get('/integrations/github', async (req, res) => {
    if (!isGitHubConfigured()) {
      return res.status(503).json({
        error: 'GitHub is not configured. Add GITHUB_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const repoList = readGitHubRepos();
      if (!repoList.length) {
        return res.json({
          fetchedAt: new Date().toISOString(),
          summary: {
            total: 0,
            loaded: 0,
            failed: 0,
            stars: 0,
            openIssues: 0,
            openPullRequests: 0,
          },
          repos: [],
        });
      }
      const data = await fetchGitHubRepos(repoList, { force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[github] ${error.message}`);
      res.status(integrationErrorStatus(error)).json({
        error: error.message,
        code: error.code ?? 'UNKNOWN',
      });
    }
  });

  router.get('/integrations/tailscale', async (req, res) => {
    if (!isTailscaleConfigured()) {
      return res.status(503).json({
        error: 'Tailscale is not configured. Add TAILSCALE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const data = await fetchTailscaleDevices({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[tailscale] ${error.message}`);
      res.status(integrationErrorStatus(error)).json({
        error: error.message,
        code: error.code ?? 'UNKNOWN',
      });
    }
  });

  router.post('/integrations/tailscale/devices/:deviceId/name', async (req, res) => {
    if (!isTailscaleConfigured()) {
      return res.status(503).json({
        error: 'Tailscale is not configured. Add TAILSCALE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const result = await renameTailscaleDevice(req.params.deviceId, req.body?.name);
      res.json({ ok: true, ...result });
    } catch (error) {
      if (error.code === 'INVALID_DEVICE_ID' || error.code === 'INVALID_DEVICE_NAME') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      console.error(`[tailscale] rename failed: ${error.message}`);
      res.status(integrationErrorStatus(error)).json({
        error: error.message,
        code: error.code ?? 'UNKNOWN',
      });
    }
  });

  router.get('/integrations/opencode', async (req, res) => {
    if (!isOpenCodeConfigured()) {
      return res.status(503).json({
        error: 'OpenCode is not configured. Add OPENCODE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const data = await fetchOpenCodeInfo({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[opencode] ${error.message}`);
      res.status(integrationErrorStatus(error)).json({
        error: error.message,
        code: error.code ?? 'UNKNOWN',
      });
    }
  });

  router.get('/integrations/opencode/usage', async (req, res) => {
    if (!isOpenCodeUsageConfigured()) {
      return res.status(503).json({
        error: 'OpenCode usage is not configured. Add OPENCODE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const data = await fetchOpenCodeUsage({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[opencode-usage] ${error.message}`);
      const status =
        error.code === 'UPSTREAM_UNREACHABLE'
          ? 504
          : error.code === 'UPSTREAM_ERROR'
            ? 502
            : 500;
      res.status(status).json({ error: error.message, code: error.code ?? 'UNKNOWN' });
    }
  });

  router.get('/integrations/opencode/local', async (req, res) => {
    try {
      const data = await fetchOpenCodeLocalInfo({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[opencode-info] ${error.message}`);
      const status =
        error.code === 'OPENCODE_SERVICE_UNAVAILABLE' || error.code === 'UPSTREAM_UNREACHABLE'
          ? 503
          : error.code === 'UPSTREAM_ERROR'
            ? 502
            : 500;
      res.status(status).json({ error: error.message, code: error.code ?? 'UNKNOWN' });
    }
  });

  router.get('/integrations/opencode/chat/models', async (req, res) => {
    if (!isOpenCodeChatConfigured()) {
      return res.status(503).json({
        error: 'OpenCode chat is not configured. Add OPENCODE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    try {
      const data = await fetchOpenCodeGoModels({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[opencode-chat] ${error.message}`);
      const status =
        error.code === 'UPSTREAM_UNREACHABLE'
          ? 504
          : error.code === 'UPSTREAM_ERROR'
            ? 502
            : 500;
      res.status(status).json({ error: error.message, code: error.code ?? 'UNKNOWN' });
    }
  });

  router.post('/integrations/opencode/chat', async (req, res) => {
    if (!isOpenCodeChatConfigured()) {
      return res.status(503).json({
        error: 'OpenCode chat is not configured. Add OPENCODE_API_KEY to .env.',
        code: 'NOT_CONFIGURED',
      });
    }

    const messages = normalizeChatMessages(req.body?.messages);
    if (!messages) {
      return res.status(400).json({
        error: 'Invalid messages payload: send 1–200 messages with role and non-empty content.',
      });
    }

    const model = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
    if (!model) {
      return res.status(400).json({ error: 'A model is required.' });
    }

    const sessionId = isValidChatSessionId(req.body?.conversationId)
      ? req.body.conversationId
      : `ses_${randomUUID()}`;

    const controller = new AbortController();
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        controller.abort();
      }
    });

    let upstream;
    try {
      upstream = await requestOpenCodeGoChat({
        model,
        messages,
        sessionId,
        signal: controller.signal,
      });
    } catch (error) {
      if (clientClosed) return;
      if (error.code === 'INVALID_MODEL') {
        return res.status(400).json({ error: error.message, code: error.code });
      }
      console.error(`[opencode-chat] ${error.message}`);
      const status = error.code === 'NOT_CONFIGURED' ? 503 : error.code === 'UPSTREAM_UNREACHABLE' ? 504 : 502;
      return res.status(status).json({ error: error.message, code: error.code ?? 'UNKNOWN' });
    }

    if (!upstream.ok) {
      const message = await readChatError(upstream);
      const passthrough = new Map([
        [400, 400],
        [401, 401],
        [403, 403],
        [404, 404],
        [429, 429],
      ]);
      const status = passthrough.get(upstream.status) ?? 502;
      return res.status(status).json({
        error: message ?? `OpenCode Go inference responded with HTTP ${upstream.status}`,
      });
    }

    if (!upstream.body) {
      return res.status(502).json({ error: 'OpenCode Go inference returned no response body.' });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    const reader = upstream.body.getReader();
    try {
      while (!clientClosed) {
        const { value, done } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } catch (error) {
      if (!clientClosed && !controller.signal.aborted) {
        console.error(`[opencode-chat] stream error: ${error.message}`);
        try {
          res.write(
            `data: ${JSON.stringify({ error: { message: 'The response stream was interrupted.' } })}\n\n`,
          );
        } catch {
          // The client likely disconnected.
        }
      }
    } finally {
      if (clientClosed || controller.signal.aborted) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel errors after disconnect.
        }
      }
      if (!res.writableEnded) res.end();
    }
  });

  router.get('/integrations/opencode/agents', async (req, res) => {
    try {
      const data = await fetchOpenCodeAgents({ force: req.query.refresh === '1' });
      res.json(data);
    } catch (error) {
      console.error(`[opencode-agents] ${error.message}`);
      const status =
        error.code === 'OPENCODE_SERVICE_UNAVAILABLE' || error.code === 'UPSTREAM_UNREACHABLE'
          ? 503
          : error.code === 'UPSTREAM_ERROR'
            ? 502
            : 500;
      res.status(status).json({ error: error.message, code: error.code ?? 'UNKNOWN' });
    }
  });

  router.post('/integrations/opencode/agents/:agentId/project', (req, res) => {
    try {
      const project = setOpenCodeAgentProject(req.params.agentId, req.body?.project);
      res.json({ ok: true, agentId: req.params.agentId, project });
    } catch (error) {
      console.error(`[opencode-agents] could not save project: ${error.message}`);
      const status =
        error.code === 'INVALID_AGENT' || error.code === 'INVALID_PROJECT' ? 400 : 500;
      res.status(status).json({ error: error.message, code: error.code ?? 'SAVE_FAILED' });
    }
  });

  // SSE stream for live updates and dev hot reload.
  router.get('/events', (req, res) => {
    subscribe(req, res);
  });

  return router;
}
