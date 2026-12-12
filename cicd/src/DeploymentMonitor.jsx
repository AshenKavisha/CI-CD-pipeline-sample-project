import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Paper, Stack, Typography, Table, TableBody, TableCell, TableHead, TableRow, TableContainer } from '@mui/material';

const API = import.meta.env.VITE_API_URL || '/api';
const panel = { p: 3, bgcolor: '#111827', color: '#e2e8f0', mb: 3 };
const cell = { color: '#cbd5e1', borderColor: '#263247' };
function Status({ value }) {
  const status = String(value || 'unknown').toLowerCase();
  const color = ['success','successful'].includes(status) ? '#4ade80' : ['failed','failure','aborted'].includes(status) ? '#fca5a5' : ['running','in_progress','queued','pending','committed'].includes(status) ? '#60a5fa' : '#fbbf24';
  return <Chip size="small" label={status.replaceAll('_',' ').toUpperCase()} sx={{ bgcolor: '#1e293b', color }} />;
}
function date(value) { return value ? new Date(value).toLocaleString() : '—'; }
async function request(path, signal) {
  const response = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }, signal });
  if (response.status === 401) throw Object.assign(new Error('Session expired.'), { unauthorized: true });
  if (!response.ok) throw new Error(`Deployment API returned ${response.status}.`);
  return response.json();
}
export default function DeploymentMonitor({ visible, showPipeline, showHistory, selectedId, onSelect, onOpenPipeline, onUnauthorized }) {
  const [rows, setRows] = useState([]);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const data = await request('/deployments', controller.signal);
        if (controller.signal.aborted) return;
        setRows(data.deployments);
        const id = selectedId ?? data.deployments[0]?.id;
        if (id != null && showPipeline) {
          const result = await request(`/deployments/${id}`, controller.signal);
          if (!controller.signal.aborted) setDetail(result);
        } else setDetail(null);
        if (!controller.signal.aborted) setError('');
      } catch (err) {
        if (!controller.signal.aborted) {
          if (err.unauthorized) onUnauthorized();
          else setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(poll, 5000);
        }
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
    // Authentication callback is stable in behavior; avoid restarting on parent renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, selectedId, showPipeline, refresh]);
  if (!visible) return null;
  const current = selectedId ?? rows[0]?.id;
  const active = detail?.deployment?.id === current ? detail : null;
  const build = active?.deployment;
  return <Stack spacing={2}>
    {error && <Alert severity="warning">Live refresh failed: {error} Previously loaded data may be stale.</Alert>}
    {showPipeline && <Paper sx={panel}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Typography variant="h6">Live CI/CD pipeline</Typography>
        <Button onClick={() => setRefresh(v => v + 1)}>Refresh</Button>
      </Stack>
      <Typography variant="caption" color="#94a3b8">Automatically refreshes every 5 seconds after each request.</Typography>
      {loading ? <Box sx={{ py: 3 }}><CircularProgress size={24}/></Box> : !build ? <Typography sx={{ mt: 2 }} color="#94a3b8">{rows.length ? 'Loading selected deployment…' : 'No tracked deployments yet.'}</Typography> : <Stack spacing={2} sx={{ mt: 2 }}>
        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Typography variant="h6">Deployment #{build.id}</Typography><Status value={build.status}/><Chip label={`Jenkins #${build.build_number ?? '—'}`} sx={{ color: '#cbd5e1', bgcolor: '#1e293b' }}/></Stack>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>Commit: {build.commit_sha || 'Pending'}</Typography>
        <Typography variant="body2">Queue ID: {build.queue_id ?? '—'} · Started: {date(build.created_at)}</Typography>
        <Typography variant="body2">Finished: {date(build.finished_at)}</Typography>
        {build.error_message && <Alert severity="warning">{build.error_message}</Alert>}
        <Box sx={{ border: '1px solid #263247', borderRadius: 2, p: 2 }}>
          <Stack spacing={2}>
            <Stack direction="row" justifyContent="space-between"><Typography>GitHub commit</Typography><Status value={build.commit_sha ? 'success' : 'pending'}/></Stack>
            <Stack direction="row" justifyContent="space-between"><Typography>Jenkins queue</Typography><Status value={build.build_number ? 'success' : build.queue_id ? 'queued' : 'unknown'}/></Stack>
            {active.stagesAvailable ? active.stages.map((stage, i) => <Stack key={`${stage.name}-${i}`} direction="row" justifyContent="space-between" alignItems="center" gap={1}><Box><Typography>{stage.name}</Typography>{Number.isFinite(stage.durationMillis) && <Typography variant="caption" color="#94a3b8">{(stage.durationMillis / 1000).toFixed(1)} s</Typography>}</Box><Status value={stage.status}/></Stack>) : <Typography variant="body2" color="#94a3b8">Jenkins stage details are not available yet.</Typography>}
          </Stack>
        </Box>
        <Alert severity="info">Build success means website artifacts were generated. Public website publishing is not implemented yet.</Alert>
      </Stack>}
    </Paper>}
    {showHistory && <Paper sx={panel}>
      <Typography variant="h6">Deployment history</Typography>
      <Typography variant="body2" color="#94a3b8" sx={{ mb: 2 }}>Your latest 50 tracked deployments.</Typography>
      <TableContainer><Table size="small"><TableHead><TableRow>{['Deployment','Commit','Build','Status','Created','Details'].map(label => <TableCell key={label} sx={cell}>{label}</TableCell>)}</TableRow></TableHead><TableBody>
        {rows.map(row => <TableRow key={row.id} selected={row.id === current}><TableCell sx={cell}>#{row.id}</TableCell><TableCell sx={cell}>{row.commit_sha?.slice(0,7) || '—'}</TableCell><TableCell sx={cell}>{row.build_number ?? '—'}</TableCell><TableCell sx={cell}><Status value={row.status}/></TableCell><TableCell sx={cell}>{date(row.created_at)}</TableCell><TableCell sx={cell}><Button size="small" onClick={() => { onSelect(row.id); onOpenPipeline(); }}>View</Button></TableCell></TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={6} sx={cell}>{loading ? 'Loading…' : 'No deployment records found.'}</TableCell></TableRow>}
      </TableBody></Table></TableContainer>
    </Paper>}
  </Stack>;
}
