
-- ==========================================
-- PipelineLab v2.0 Database Structure
-- ==========================================

-- USERS
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Case-insensitive email protection
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique
ON users (LOWER(email));

-- WORKSPACES
CREATE TABLE IF NOT EXISTS workspaces (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE,
    html TEXT NOT NULL DEFAULT '',
    css TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),

    CONSTRAINT fk_workspace_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

-- DEPLOYMENTS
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
