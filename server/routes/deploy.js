
const express = require('express');

const pool = require('../db');
const authenticate = require('../middleware/auth');

const validateWebsite = require('../utils/validateWebsite');
const { commitWebsite } = require('../services/github');
const enqueueDeployment = require('../services/deploymentQueue');
const { triggerBuild } = require('../services/jenkins');

const router = express.Router();

const activeUsers = new Set();
const lastDeployment = new Map();

const COOLDOWN_MS = 60000;

const DEPLOYMENT_MODE =
    process.env.DEPLOYMENT_MODE || 'direct';

router.use(authenticate);

router.post('/', async (req, res) => {
    const userId = req.user.userId;

    if (activeUsers.has(userId)) {
        return res.status(409).json({
            error: 'A deployment request is already processing.'
        });
    }

    const previousTime = lastDeployment.get(userId) || 0;

    if (Date.now() - previousTime < COOLDOWN_MS) {
        return res.status(429).json({
            error: 'Please wait 60 seconds between deployment requests.'
        });
    }

    activeUsers.add(userId);

    let deploymentId;

    try {
        // Prevent overlapping deployments.
        const activeDeployment = await pool.query(
            `SELECT id
             FROM deployments
             WHERE user_id = $1
               AND status IN (
                   'pending',
                   'committed',
                   'queued',
                   'running'
               )
             LIMIT 1`,
            [userId]
        );

        if (activeDeployment.rowCount > 0) {
            return res.status(409).json({
                error: 'Your previous deployment is still processing.'
            });
        }

        const result = await pool.query(
            `SELECT html, css
             FROM workspaces
             WHERE user_id = $1`,
            [userId]
        );

        const workspace = result.rows[0];

        if (!workspace) {
            return res.status(404).json({
                error: 'Save your website draft before deploying.'
            });
        }

        let validated;

        try {
            validated = validateWebsite(
                workspace.html,
                workspace.css
            );
        } catch (error) {
            return res.status(400).json({
                error: error.message
            });
        }

        lastDeployment.set(userId, Date.now());

        const record = await pool.query(
            `INSERT INTO deployments (user_id)
             VALUES ($1)
             RETURNING id`,
            [userId]
        );

        deploymentId = record.rows[0].id;

        const resultInfo = await enqueueDeployment(async () => {
            const commit = await commitWebsite(
                userId,
                validated.html,
                validated.css
            );

            await pool.query(
                `UPDATE deployments
                 SET commit_sha = $2,
                     commit_url = $3,
                     status = 'committed',
                     updated_at = NOW()
                 WHERE id = $1`,
                [
                    deploymentId,
                    commit.commitSha,
                    commit.commitUrl
                ]
            );

            // Production worker mode.
            if (DEPLOYMENT_MODE === 'worker') {
                return {
                    ...commit,
                    status: 'committed',
                    queueId: null,
                    deploymentId
                };
            }

            // Existing local direct mode.
            let build;

            try {
                build = await triggerBuild(
                    commit.commitSha,
                    userId
                );
            } catch (error) {
                console.error(
                    'Jenkins trigger error:',
                    error.message
                );
            }

            const status = build?.queueId
                ? 'queued'
                : 'unknown';

            await pool.query(
                `UPDATE deployments
                 SET queue_id = $2,
                     status = $3,
                     updated_at = NOW(),
                     error_message = $4
                 WHERE id = $1`,
                [
                    deploymentId,
                    build?.queueId || null,
                    status,
                    status === 'unknown'
                        ? 'Jenkins queue confirmation unavailable.'
                        : null
                ]
            );

            return {
                ...commit,
                status,
                queueId: build?.queueId || null,
                deploymentId
            };
        });

        let message;

        if (resultInfo.status === 'committed') {
            message =
                'Website committed. Waiting for deployment worker.';
        } else if (resultInfo.status === 'queued') {
            message =
                'Website committed and Jenkins build requested.';
        } else {
            message =
                'Website committed, but Jenkins confirmation failed. Check Jenkins before retrying.';
        }

        return res.status(201).json({
            ...resultInfo,
            message
        });

    } catch (error) {
        console.error(
            'Deployment error:',
            error.message
        );

        if (deploymentId) {
            await pool.query(
                `UPDATE deployments
                 SET status = 'unknown',
                     error_message =
                         'Deployment interrupted; check GitHub and Jenkins.',
                     updated_at = NOW()
                 WHERE id = $1
                   AND status IN ('pending', 'committed')`,
                [deploymentId]
            ).catch(console.error);
        }

        return res.status(503).json({
            error: 'Unable to commit website. Please try again later.'
        });

    } finally {
        activeUsers.delete(userId);
    }
});

module.exports = router;
