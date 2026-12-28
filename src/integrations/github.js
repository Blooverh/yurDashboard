// GitHub API integration: stats and recent activity for tracked repositories.
// Docs: https://docs.github.com/en/rest

const API_BASE = 'https://api.github.com';
const CACHE_TTL_MS = 300_000;
const REQUEST_TIMEOUT_MS = 10_000;

const repoCache = new Map();

export function isGitHubConfigured() {
  return Boolean(process.env.GITHUB_API_KEY);
}

function requireApiKey() {
  const apiKey = process.env.GITHUB_API_KEY;
  if (!apiKey) {
    const error = new Error('GITHUB_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }
  return apiKey;
}

async function readErrorDetail(response) {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text);
      return typeof parsed?.message === 'string' ? parsed.message : '';
    } catch {
      return '';
    }
  } catch {
    return '';
  }
}

async function githubFetch(path, apiKey, { allowNotFound = false } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'YurDashboard',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'GitHub API request timed out'
        : 'Could not reach the GitHub API',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (response.status === 404 && allowNotFound) {
    return null;
  }

  if (!response.ok) {
    const detail = response.status === 401 ? '' : await readErrorDetail(response);
    let message;
    if (response.status === 401) {
      message = 'GitHub API rejected the API key (HTTP 401)';
    } else if (detail) {
      message = `GitHub API error (HTTP ${response.status}): ${detail}`;
    } else {
      message = `GitHub API responded with HTTP ${response.status}`;
    }
    const error = new Error(message);
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  return response;
}

function parseLinkLastPage(linkHeader) {
  if (!linkHeader) return null;
  const match = linkHeader.match(/<[^>]+[?&]page=(\d+)[^>]*>;\s*rel="last"/);
  return match ? Number.parseInt(match[1], 10) : null;
}

async function fetchOpenPullRequestCount(basePath, apiKey) {
  const response = await githubFetch(`${basePath}/pulls?state=open&per_page=1`, apiKey, {
    allowNotFound: true,
  });
  if (!response) return null;
  const items = await response.json();
  if (!Array.isArray(items) || items.length === 0) return 0;
  const lastPage = parseLinkLastPage(response.headers.get('link'));
  return lastPage ?? items.length;
}

async function fetchLatestRelease(basePath, apiKey) {
  const response = await githubFetch(`${basePath}/releases/latest`, apiKey, {
    allowNotFound: true,
  });
  if (!response) return null;
  const release = await response.json();
  if (!release?.tag_name) return null;
  return {
    tag: release.tag_name,
    name: release.name || release.tag_name,
    url: release.html_url ?? '',
    publishedAt: release.published_at ?? release.created_at ?? null,
  };
}

async function fetchRecentCommits(basePath, apiKey) {
  const response = await githubFetch(`${basePath}/commits?per_page=3`, apiKey, {
    allowNotFound: true,
  });
  if (!response) return [];
  const commits = await response.json();
  if (!Array.isArray(commits)) return [];
  return commits.map((entry) => {
    const message = typeof entry?.commit?.message === 'string' ? entry.commit.message : '';
    return {
      sha: typeof entry?.sha === 'string' ? entry.sha.slice(0, 7) : '',
      message: message.split('\n')[0],
      author: entry?.commit?.author?.name ?? entry?.author?.login ?? '',
      date: entry?.commit?.author?.date ?? entry?.commit?.committer?.date ?? null,
      url: entry?.html_url ?? '',
    };
  });
}

async function fetchRepoData(repo, apiKey) {
  const [owner, name] = repo.split('/');
  const basePath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  let metaResponse;
  try {
    metaResponse = await githubFetch(basePath, apiKey);
  } catch (error) {
    if (error.code === 'UPSTREAM_ERROR' && error.upstreamStatus === 404) {
      return { repo, error: 'Repository not found or not accessible with this key.' };
    }
    throw error;
  }

  const meta = await metaResponse.json();

  const [pullsResult, releaseResult, commitsResult] = await Promise.allSettled([
    fetchOpenPullRequestCount(basePath, apiKey),
    fetchLatestRelease(basePath, apiKey),
    fetchRecentCommits(basePath, apiKey),
  ]);

  const openPullRequests = pullsResult.status === 'fulfilled' ? pullsResult.value : null;
  const rawOpenIssues = Number(meta.open_issues_count ?? 0);
  const openIssues =
    openPullRequests === null ? rawOpenIssues : Math.max(rawOpenIssues - openPullRequests, 0);
  const latestRelease = releaseResult.status === 'fulfilled' ? releaseResult.value : null;
  const commits = commitsResult.status === 'fulfilled' ? commitsResult.value : [];

  return {
    repo,
    fullName: meta.full_name ?? repo,
    description: meta.description ?? null,
    url: meta.html_url ?? `https://github.com/${repo}`,
    private: Boolean(meta.private),
    archived: Boolean(meta.archived),
    fork: Boolean(meta.fork),
    language: meta.language ?? null,
    stars: Number(meta.stargazers_count ?? 0),
    forks: Number(meta.forks_count ?? 0),
    openIssues,
    openPullRequests,
    pushedAt: meta.pushed_at ?? null,
    latestRelease,
    commits,
    error: null,
  };
}

function summarizeRepos(repos) {
  let loaded = 0;
  let stars = 0;
  let openIssues = 0;
  let openPullRequests = 0;
  for (const repo of repos) {
    if (repo.error) continue;
    loaded += 1;
    stars += repo.stars ?? 0;
    openIssues += repo.openIssues ?? 0;
    openPullRequests += repo.openPullRequests ?? 0;
  }
  return {
    total: repos.length,
    loaded,
    failed: repos.length - loaded,
    stars,
    openIssues,
    openPullRequests,
  };
}

export async function fetchGitHubRepos(repoList, { force = false } = {}) {
  const apiKey = requireApiKey();
  const now = Date.now();

  const repos = await Promise.all(
    repoList.map(async (repo) => {
      const key = repo.toLowerCase();
      const cached = repoCache.get(key);
      if (!force && cached && now < cached.expiresAt) {
        return cached.data;
      }
      const data = await fetchRepoData(repo, apiKey);
      repoCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
      return data;
    }),
  );

  return {
    fetchedAt: new Date().toISOString(),
    summary: summarizeRepos(repos),
    repos,
  };
}
