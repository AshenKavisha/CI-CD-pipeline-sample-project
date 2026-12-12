
function getConfig() {
  const config = {
    url: process.env.JENKINS_URL,
    username: process.env.JENKINS_USERNAME,
    token: process.env.JENKINS_API_TOKEN,
    job: process.env.JENKINS_JOB,
  };

  if (
    !config.url ||
    !config.username ||
    !config.token ||
    !config.job
  ) {
    throw new Error('Jenkins configuration is missing.');
  }

  return config;
}

async function jenkinsRequest(path, options = {}) {
  const config = getConfig();

  const auth = Buffer.from(
    `${config.username}:${config.token}`
  ).toString('base64');

  const response = await fetch(
    `${config.url.replace(/(?<!\/)\/+$/, '')}${path}`,
    {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Basic ${auth}`,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    }
  );

  if (!response.ok) {
    const error = new Error(
      `Jenkins request failed: ${response.status}`
    );

    error.status = response.status;
    throw error;
  }

  return response;
}

async function triggerBuild(
  commitSha,
  userId,
  environment = 'dev'
) {
  if (!['dev', 'prod'].includes(environment)) {
    throw new Error('Invalid deployment environment.');
  }
  if (!/^[a-f0-9]{40}$/i.test(commitSha)) {
    throw new Error('Invalid Git commit SHA.');
  }

  if (!/^[1-9][0-9]{0,17}$/.test(String(userId))) {
    throw new Error('Invalid user ID.');
  }

  const { job } = getConfig();

  const params = new URLSearchParams({
  COMMIT_SHA: commitSha,
  USER_ID: String(userId),
  TARGET_ENV: environment,
});

  const response = await jenkinsRequest(
    `/job/${encodeURIComponent(job)}/buildWithParameters`,
    {
      method: 'POST',
      headers: {
        'Content-Type':
          'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    }
  );

  const queueUrl = response.headers.get('location');

  const queueId = queueUrl
    ?.match(/\/queue\/item\/(\d+)/)?.[1];

  return {
    status: 'queued',
    queueId: queueId ? Number(queueId) : null,
    commitSha,
  };
}

async function getQueueStatus(queueId) {
  if (!Number.isSafeInteger(queueId) || queueId <= 0) {
    throw new Error('Invalid queue ID.');
  }

  const response = await jenkinsRequest(
    `/queue/item/${queueId}/api/json`
  );

  return response.json();
}

async function getBuildStatus(buildNumber) {
  if (
    !Number.isSafeInteger(buildNumber) ||
    buildNumber <= 0
  ) {
    throw new Error('Invalid build number.');
  }

  const { job } = getConfig();

  const response = await jenkinsRequest(
    `/job/${encodeURIComponent(job)}/${buildNumber}/api/json`
  );

  return response.json();
}

async function findBuild(queueId) {
  const { job } = getConfig();

  const response = await jenkinsRequest(
    `/job/${encodeURIComponent(job)}/api/json?tree=builds[number,queueId]{0,30}`
  );

  const data = await response.json();

  return data.builds.find(
    build => String(build.queueId) === String(queueId)
  );
}

async function getStages(buildNumber) {
  const { job } = getConfig();

  const response = await jenkinsRequest(
    `/job/${encodeURIComponent(job)}/${buildNumber}/wfapi/describe`
  );

  return (await response.json()).stages || [];
}

module.exports = {
  findBuild,
  getStages,
  triggerBuild,
  getQueueStatus,
  getBuildStatus,
};

