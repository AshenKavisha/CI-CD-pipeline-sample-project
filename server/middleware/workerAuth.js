
const crypto = require('crypto');

function workerAuth(req, res, next) {
    const expectedToken = process.env.WORKER_TOKEN;

    if (!expectedToken || expectedToken.length < 32) {
        return res.status(503).json({
            error: 'Worker authentication is unavailable.'
        });
    }

    const authorization = req.headers.authorization || '';

    if (!authorization.startsWith('Bearer ')) {
        return res.status(401).json({
            error: 'Worker authentication required.'
        });
    }

    const providedToken = authorization.slice(7);

    const expectedHash = crypto
        .createHash('sha256')
        .update(expectedToken)
        .digest();

    const providedHash = crypto
        .createHash('sha256')
        .update(providedToken)
        .digest();

    if (!crypto.timingSafeEqual(expectedHash, providedHash)) {
        return res.status(401).json({
            error: 'Invalid worker credentials.'
        });
    }

    next();
}

module.exports = workerAuth;
