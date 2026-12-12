
const express = require('express');
const pool = require('../db');
const authenticate = require('../middleware/auth');
const { getStages } = require('../services/jenkins');

const router = express.Router();

const workerMode =
    process.env.DEPLOYMENT_MODE === 'worker';

const publicColumns = `
    id, user_id, commit_sha, commit_url,
    queue_id, build_number, status,
    error_message, created_at, updated_at,
    finished_at, pipeline_stages
`;

router.use(authenticate);

router.get('/', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT ${publicColumns}
             FROM deployments
             WHERE user_id = $1
             ORDER BY created_at DESC, id DESC
             LIMIT 50`,
            [req.user.userId]
        );

        res.json({ deployments: rows });

    } catch (error) {
        res.status(500).json({
            error: 'Unable to load deployments.'
        });
    }
});

router.get('/:id', async (req, res) => {
    if (
        !/^\d{1,10}$/.test(req.params.id) ||
        Number(req.params.id) > 2147483647
    ) {
        return res.status(400).json({
            error: 'Invalid deployment ID.'
        });
    }

    try {
        const { rows } = await pool.query(
            `SELECT ${publicColumns}
             FROM deployments
             WHERE id = $1 AND user_id = $2`,
            [req.params.id, req.user.userId]
        );

        const deployment = rows[0];

        if (!deployment) {
            return res.status(404).json({
                error: 'Deployment not found.'
            });
        }

        let stages = deployment.pipeline_stages || [];
        let stagesAvailable = stages.length > 0;

        if (
            !workerMode &&
            deployment.build_number &&
            deployment.status !== 'unknown'
        ) {
            try {
                stages = (
                    await getStages(deployment.build_number)
                ).map(({ name, status, durationMillis }) => ({
                    name,
                    status,
                    durationMillis
                }));

                stagesAvailable = true;

            } catch (error) {
                console.error('Stage API:', error.message);
            }
        }

        res.json({
            deployment,
            stages,
            stagesAvailable
        });

    } catch (error) {
        res.status(500).json({
            error: 'Unable to load deployment.'
        });
    }
});

module.exports = router;
