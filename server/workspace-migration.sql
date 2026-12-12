
BEGIN;

ALTER TABLE deployments
ADD COLUMN IF NOT EXISTS worker_id VARCHAR(100),
ADD COLUMN IF NOT EXISTS claim_token UUID,
ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS pipeline_stages JSONB
    NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_deployments_worker_queue
ON deployments (created_at, id)
WHERE status = 'committed';

CREATE INDEX IF NOT EXISTS idx_deployments_worker_lease
ON deployments (lease_expires_at)
WHERE claim_token IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_deployment
ON deployments (user_id)
WHERE status IN (
    'pending',
    'committed',
    'queued',
    'running'
);

COMMIT;
