
const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const workerAuth = require('../middleware/workerAuth');

const router = express.Router();

router.use(workerAuth);

const terminalStatuses = [
    'success',
    'failed',
    'aborted',
    'unstable',
    'unknown',
    'trigger_failed'
];

// Claim the next available deployment
router.post('/claim', async (req, res) => {
    const { workerId } = req.body || {};

    if (
        typeof workerId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(workerId)
    ) {
        return res.status(400).json({
            error: 'Invalid worker ID.'
        });
    }

    try {
        const claimToken = crypto.randomUUID();

        await pool.query(`
    UPDATE deployments
    SET error_message =
        'Worker connection interrupted. Manual reconciliation required.',
        updated_at = NOW()
    WHERE status IN ('committed', 'queued', 'running')
      AND claim_token IS NOT NULL
      AND lease_expires_at <= NOW()
      AND error_message IS DISTINCT FROM
          'Worker connection interrupted. Manual reconciliation required.'
`);

        const { rows } = await pool.query(
            `WITH next_job AS (
                SELECT id
                FROM deployments
                WHERE status = 'committed'
                  AND commit_sha IS NOT NULL
                  AND claim_token IS NULL
                ORDER BY created_at, id
                FOR UPDATE SKIP LOCKED
                LIMIT 1
            )
            UPDATE deployments AS d
            SET worker_id = $1,
                claim_token = $2,
                claimed_at = NOW(),
                lease_expires_at =
                    NOW() + INTERVAL '2 minutes',
                updated_at = NOW()
            FROM next_job
            WHERE d.id = next_job.id
            RETURNING d.id,
                      d.user_id,
                      d.commit_sha,
                      d.claim_token`,
            [workerId, claimToken]
        );

        return res.json({
            deployment: rows[0] || null
        });

    } catch (error) {
        console.error('Worker claim:', error.message);

        return res.status(500).json({
            error: 'Unable to claim deployment.'
        });
    }
});

// Renew an active deployment lease
router.post('/:id/heartbeat', async (req, res) => {
    const { claimToken } = req.body || {};

    try {
        const result = await pool.query(
            `UPDATE deployments
             SET lease_expires_at =
                 NOW() + INTERVAL '2 minutes'
             WHERE id = $1
               AND claim_token = $2
               AND lease_expires_at > NOW()
               AND status IN (
                   'committed', 'queued', 'running'
               )`,
            [req.params.id, claimToken]
        );

        if (!result.rowCount) {
            return res.status(409).json({
                error: 'Deployment claim is no longer valid.'
            });
        }

        return res.json({ success: true });

    } catch (error) {
        return res.status(500).json({
            error: 'Unable to renew deployment lease.'
        });
    }
});

// Update deployment progress
router.post('/:id/status', async (req, res) => {
    const {
        claimToken,
        status,
        queueId,
        buildNumber,
        stages,
        errorMessage
    } = req.body || {};

    const allowedStatuses = [
        'queued',
        'running',
        ...terminalStatuses
    ];

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
            error: 'Invalid deployment status.'
        });
    }

    const safeStages = Array.isArray(stages)
        ? stages.slice(0, 50).map(stage => ({
            name: String(stage.name || '').slice(0, 150),
            status: String(stage.status || '').slice(0, 30),
            durationMillis:
                Number(stage.durationMillis) || 0
        }))
        : null;

    const terminal = terminalStatuses.includes(status);

    try {
        const result = await pool.query(
            `UPDATE deployments
             SET status = $3,
                 queue_id = COALESCE($4, queue_id),
                 build_number =
                     COALESCE($5, build_number),
                 pipeline_stages =
                     COALESCE($6::jsonb, pipeline_stages),
                 error_message = $7,
                 updated_at = NOW(),
                 finished_at = CASE
                     WHEN $8 THEN NOW()
                     ELSE NULL
                 END,
                 lease_expires_at = CASE
                     WHEN $8 THEN NULL
                     ELSE NOW() + INTERVAL '2 minutes'
                 END
             WHERE id = $1
               AND claim_token = $2
               AND lease_expires_at > NOW()
               AND status IN (
                   'committed', 'queued', 'running'
               )`,
            [
                req.params.id,
                claimToken,
                status,
                queueId || null,
                buildNumber || null,
                safeStages
                    ? JSON.stringify(safeStages)
                    : null,
                errorMessage
                    ? String(errorMessage).slice(0, 500)
                    : null,
                terminal
            ]
        );

        if (!result.rowCount) {
            return res.status(409).json({
                error: 'Deployment claim is no longer valid.'
            });
        }

        return res.json({ success: true });

    } catch (error) {
        console.error('Worker status:', error.message);

        return res.status(500).json({
            error: 'Unable to update deployment.'
        });
    }
});

module.exports = router;
