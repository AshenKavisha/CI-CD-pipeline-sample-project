
const API_URL = 'https://api.github.com';

function getConfig() {
  const config = {
    token: process.env.GITHUB_TOKEN,
    owner: process.env.GITHUB_OWNER,
    repo: process.env.GITHUB_REPO,
    branch: process.env.GITHUB_BRANCH || 'main',
  };

  if (!config.token || !config.owner || !config.repo) {
    throw new Error('GitHub configuration is missing.');
  }

  return config;
}

async function githubRequest(path, method = 'GET', body) {
  const config = getConfig();

  const response = await fetch(
    `${API_URL}/repos/${config.owner}/${config.repo}${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    const error = new Error(
      `GitHub request failed: ${response.status}`
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

async function commitWebsite(userId, html, css) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new Error('Invalid user ID.');
  }

  if (typeof html !== 'string' || typeof css !== 'string') {
    throw new Error('Invalid website content.');
  }

  const { branch } = getConfig();
  const environment =
  process.env.DEPLOYMENT_MODE === 'worker'
    ? 'prod'
    : 'dev';

const folder = `websites/${environment}/user-${userId}`;

  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>PipelineLab Website</title>
  <link rel="stylesheet" href="./style.css">
</head>
<body>
${html}
</body>
</html>`;

  // Get the current branch reference.
  const ref = await githubRequest(
    `/git/ref/heads/${branch}`
  );

  const latestCommitSha = ref.object.sha;

  // Get the current commit and its tree.
  const latestCommit = await githubRequest(
    `/git/commits/${latestCommitSha}`
  );

  // Create HTML and CSS blobs.
  const [htmlBlob, cssBlob] = await Promise.all([
    githubRequest('/git/blobs', 'POST', {
      content: Buffer.from(indexHtml).toString('base64'),
      encoding: 'base64',
    }),

    githubRequest('/git/blobs', 'POST', {
      content: Buffer.from(css).toString('base64'),
      encoding: 'base64',
    }),
  ]);

  // Create a tree containing both website files.
  const tree = await githubRequest('/git/trees', 'POST', {
    base_tree: latestCommit.tree.sha,
    tree: [
      {
        path: `${folder}/index.html`,
        mode: '100644',
        type: 'blob',
        sha: htmlBlob.sha,
      },
      {
        path: `${folder}/style.css`,
        mode: '100644',
        type: 'blob',
        sha: cssBlob.sha,
      },
    ],
  });

  // Create a single Git commit.
  const commit = await githubRequest('/git/commits', 'POST', {
    message: `Deploy ${environment} website for user-${userId}`,
    tree: tree.sha,
    parents: [latestCommitSha],
  });

  // Update the branch without force-pushing.
  await githubRequest(
    `/git/refs/heads/${branch}`,
    'PATCH',
    {
      sha: commit.sha,
      force: false,
    }
  );

  return {
    commitSha: commit.sha,
    commitUrl: commit.html_url,
    folder,
    branch,
  };
}

module.exports = {
  commitWebsite,
};
