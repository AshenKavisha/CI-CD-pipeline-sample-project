
require('dotenv').config();

const os = require('os');

const {
    triggerBuild,
    getQueueStatus,
    getBuildStatus,
    findBuild,
    getStages
} = require('./services/jenkins');

const API_URL = process.env.WORKER_API_URL;
const TOKEN = process.env.WORKER_TOKEN;

const WORKER_ID =
    process.env.WORKER_ID || 'pipelinelab-local-worker';

const POLL_INTERVAL = 5000;

if (!API_URL || !TOKEN || TOKEN.length < 32) {
    console.error('Worker configuration is missing.');
    process.exit(1);
}

const apiBase = new URL(API_URL);

if (
    apiBase.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(apiBase.hostname)
) {
    throw new Error('Worker API must use HTTPS.');
}

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

async function request(path, body) {
    const response = await fetch(
        `${API_URL.replace(/(?<!\/)\/+$/, '')}${path}`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(body),
            redirect: 'error',
            signal: AbortSignal.timeout(15000)
        }
    );

    if (!response.ok) {
        const error = new Error(
            `Worker API error: ${response.status}`
        );

        error.status = response.status;
        throw error;
    }

    return response.json();
}

async function updateStatus(job, status, details = {}) {
    return request(`/${job.id}/status`, {
        claimToken: job.claim_token,
        status,
        ...details
    });
}

async function heartbeat(job) {
    return request(`/${job.id}/heartbeat`, {
        claimToken: job.claim_token
    });
}

async function processDeployment(job) {
    console.log(`Processing deployment #${job.id}`);

    let queueId = null;
    let buildNumber = null;

    try {
        await heartbeat(job);

        // Trigger Jenkins only once.
        const build = await triggerBuild(
    job.commit_sha,
    job.user_id,
    'prod'
);

        queueId = build.queueId;

        if (!queueId) {
            throw new Error(
                'Jenkins queue ID could not be determined.'
            );
        }

        await updateStatus(job, 'queued', {
            queueId
        });

        console.log(`Jenkins queue ID: ${queueId}`);

        // Wait for Jenkins to assign a build number.
        while (!buildNumber) {
            await heartbeat(job);

            try {
                const queue = await getQueueStatus(queueId);

                if (queue.cancelled) {
                    await updateStatus(job, 'aborted', {
                        queueId
                    });

                    return;
                }

                buildNumber =
                    queue.executable?.number || null;

            } catch (error) {
                if (error.status !== 404) {
                    throw error;
                }

                const existingBuild =
                    await findBuild(queueId);

                buildNumber =
                    existingBuild?.number || null;
            }

            if (!buildNumber) {
                await sleep(POLL_INTERVAL);
            }
        }

        console.log(`Jenkins build #${buildNumber}`);

        await updateStatus(job, 'running', {
            queueId,
            buildNumber
        });

        // Monitor Jenkins until the build finishes.
        while (true) {
            await heartbeat(job);

            const build = await getBuildStatus(buildNumber);

            let stages;

            try {
                stages = await getStages(buildNumber);
            } catch {
                // Preserve previously recorded stages.
            }

            const details = {
                queueId,
                buildNumber,
                stages
            };

            if (build.building || !build.result) {
                await updateStatus(
                    job,
                    'running',
                    details
                );

                await sleep(POLL_INTERVAL);
                continue;
            }

            const statusMap = {
                SUCCESS: 'success',
                FAILURE: 'failed',
                ABORTED: 'aborted',
                UNSTABLE: 'unstable',
                NOT_BUILT: 'aborted'
            };

            const finalStatus =
                statusMap[build.result] || 'unknown';

            await updateStatus(
                job,
                finalStatus,
                details
            );

            console.log(
                `Deployment #${job.id}: ${finalStatus}`
            );

            return;
        }

    } catch (error) {
        console.error(
            `Deployment #${job.id}: ${error.message}`
        );

        // Do not retry an uncertain Jenkins trigger.
        try {
            await updateStatus(job, 'unknown', {
                queueId,
                buildNumber,
                errorMessage:
                    'Deployment requires reconciliation.'
            });
        } catch {
            console.error(
                'Unable to report deployment status.'
            );
        }
    }
}

let stopping = false;

process.on('SIGINT', () => {
    stopping = true;
    console.log('Worker stopping after current deployment.');
});

process.on('SIGTERM', () => {
    stopping = true;
});

async function startWorker() {
    console.log('====================================');
    console.log('PipelineLab Deployment Worker');
    console.log(`Worker: ${WORKER_ID}`);
    console.log(`Machine: ${os.hostname()}`);
    console.log('====================================');

    while (!stopping) {
        try {
            const result = await request('/claim', {
                workerId: WORKER_ID
            });

            if (result.deployment) {
                await processDeployment(result.deployment);
            }

        } catch (error) {
            console.error('Worker:', error.message);
        }

        if (!stopping) {
            await sleep(POLL_INTERVAL);
        }
    }
}

startWorker().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
