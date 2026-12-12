
CREATE TABLE IF NOT EXISTS deployments (
    id SERIAL PRIMARY KEY,

    user_id INTEGER NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    commit_sha VARCHAR(40),
    commit_url TEXT,

    queue_id BIGINT,
    build_number INTEGER,

    status VARCHAR(30) NOT NULL DEFAULT 'pending',

    error_message TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,

    CONSTRAINT valid_deployment_status CHECK (
        status IN (
            'pending',
            'committed',
            'queued',
            'running',
            'success',
            'failed',
            'aborted',
            'unstable',
            'trigger_failed',
            'unknown'
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_deployments_user
ON deployments(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deployments_status
ON deployments(status);
