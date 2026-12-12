
require('dotenv').config();

const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const workspaceRoutes = require('./routes/workspace');
const deployRoutes = require('./routes/deploy');
const deploymentsRoutes = require('./routes/deployments');
const workerRoutes = require('./routes/worker');

const {
    startDeploymentTracker
} = require('./services/deploymentTracker');

const app = express();

const PORT = process.env.PORT || 5000;

const DEPLOYMENT_MODE =
    process.env.DEPLOYMENT_MODE || 'direct';

if (!['direct', 'worker'].includes(DEPLOYMENT_MODE)) {
    throw new Error('Invalid deployment mode.');
}

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/deploy', deployRoutes);
app.use('/api/deployments', deploymentsRoutes);

if (DEPLOYMENT_MODE === 'worker') {
    app.use('/api/worker', workerRoutes);
}

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        message: 'Server is running',
        deploymentMode: DEPLOYMENT_MODE
    });
});

app.listen(PORT, () => {
    if (DEPLOYMENT_MODE === 'direct') {
        startDeploymentTracker();
    }

    console.log(
        `Server running on http://localhost:${PORT}`
    );

    console.log(
        `Deployment mode: ${DEPLOYMENT_MODE}`
    );
});
