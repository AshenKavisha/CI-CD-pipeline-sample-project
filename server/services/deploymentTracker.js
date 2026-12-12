const pool = require('../db');
const { getQueueStatus, getBuildStatus, findBuild } = require('./jenkins');
let busy = false;
let timer;
const results = { SUCCESS: 'success', FAILURE: 'failed', ABORTED: 'aborted', UNSTABLE: 'unstable', NOT_BUILT: 'aborted' };

async function track(row) {
  let number = row.build_number;
  let status = row.status;
  if (!number && row.queue_id) {
    const queueId = Number(row.queue_id);
    try {
      const queue = await getQueueStatus(queueId);
      if (queue.cancelled) status = 'aborted';
      else number = queue.executable?.number;
    } catch (error) {
      if (error.status !== 404) throw error;
      number = (await findBuild(queueId))?.number;
      if (!number && Date.now() - new Date(row.created_at).getTime() > 600000) status = 'unknown';
    }
  }
  if (number) {
    const build = await getBuildStatus(number);
    const sha = build.actions?.flatMap(a => a.parameters || []).find(p => p.name === 'COMMIT_SHA')?.value;
    if (String(build.queueId) !== String(row.queue_id) || sha !== row.commit_sha) {
      status = 'unknown';
      number = null;
    } else status = build.building ? 'running' : (results[build.result] || 'unknown');
  }
  const terminal = ['success','failed','aborted','unstable'].includes(status);
  await pool.query(`UPDATE deployments SET build_number=$2,status=$3,updated_at=NOW(),finished_at=CASE WHEN $4 THEN NOW() ELSE NULL END WHERE id=$1 AND status IN ('queued','running')`, [row.id, number || null, status, terminal]);
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const { rows } = await pool.query("SELECT * FROM deployments WHERE status IN ('queued','running') ORDER BY updated_at LIMIT 20");
    for (const row of rows) {
      try { await track(row); }
      catch (error) {
        console.error('Tracking deployment', row.id, error.message);
        await pool.query('UPDATE deployments SET updated_at=NOW() WHERE id=$1', [row.id]);
      }
    }
  } catch (error) { console.error('Deployment tracker:', error.message); }
  finally { busy = false; }
}

function startDeploymentTracker() {
  if (timer) return;
  timer = setInterval(() => void tick(), 5000);
  void tick();
}
module.exports = { startDeploymentTracker };
