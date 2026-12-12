import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  CssBaseline,
  Paper,
  Stack,
  Typography,
} from '@mui/material';

import DashboardIcon from '@mui/icons-material/DashboardOutlined';
import WebIcon from '@mui/icons-material/WebOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import HistoryIcon from '@mui/icons-material/History';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunchOutlined';
import SaveIcon from '@mui/icons-material/SaveOutlined';

import WebsiteEditor from './WebsiteEditor';
import { validate } from './utils/validateWebsite';
import DeploymentMonitor from './DeploymentMonitor';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const sections = [
  { label: 'Overview', icon: <DashboardIcon /> },
  { label: 'Website Editor', icon: <WebIcon /> },
  { label: 'Pipeline', icon: <AccountTreeIcon /> },
  { label: 'Deployments', icon: <HistoryIcon /> },
];

const DEFAULT_DRAFT = {
  html: '<main><h1>Welcome to my website</h1><p>Your CI/CD learning journey starts here.</p><button>Explore</button></main>',
  css: 'main { padding: 48px; text-align: center; font-family: sans-serif; } button { background: #2563eb; color: white; padding: 12px 24px; border: 0; }',
};

function readSession() {
  try {
    const token = localStorage.getItem('token');
    const user = JSON.parse(
      localStorage.getItem('user') || 'null'
    );

    if (!token || !user) return null;

    const payload = token
      .split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const claims = JSON.parse(atob(payload));

    return claims.exp > Date.now() / 1000
      ? user
      : null;
  } catch {
    return null;
  }
}

export default function Dashboard() {
  const [user, setUser] = useState(readSession);
  const [section, setSection] = useState(0);

  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [savedDraft, setSavedDraft] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployment, setDeployment] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [lastSaved, setLastSaved] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const isDirty =
    !savedDraft ||
    draft.html !== savedDraft.html ||
    draft.css !== savedDraft.css;

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  }

  // Load the user's personal workspace.
  useEffect(() => {
    if (!user) return;

    const controller = new AbortController();

    async function loadWorkspace() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/workspace`,
          {
            headers: {
              Authorization:
                `Bearer ${localStorage.getItem('token')}`,
            },
            signal: controller.signal,
          }
        );

        if (response.status === 401) {
          logout();
          return;
        }

        if (!response.ok) {
          throw new Error('Failed to load workspace.');
        }

        const data = await response.json();

        if (controller.signal.aborted) return;

        if (data.workspace) {
          const loadedDraft = {
            html: data.workspace.html,
            css: data.workspace.css,
          };

          const issue = validate(
            loadedDraft.html,
            loadedDraft.css
          );

          if (issue) {
            throw new Error(
              `Saved workspace contains unsupported content: ${issue}`
            );
          }

          setDraft(loadedDraft);
          setSavedDraft(loadedDraft);
          setLastSaved(data.workspace.updated_at);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message);
          setLoadFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadWorkspace();

    return () => controller.abort();
  }, [user]);

  // Apply changes from either editor.
  function updateDraft(nextDraft) {
    setDraft(nextDraft);
    setSuccess('');
    setError('');
  }

  // Save the applied draft to PostgreSQL.
  async function saveWorkspace(shouldDeploy = false) {
    if (saving || deploying || loading || loadFailed) return;
    setDeploying(shouldDeploy);
    if (shouldDeploy) setDeployment(null);

    setSaving(true);
    setError('');
    setSuccess('');

    const snapshot = { ...draft };

    try {
      const issue = validate(snapshot.html, snapshot.css);

      if (issue) {
        throw new Error(issue);
      }

      const response = await fetch(
        `${API_BASE_URL}/workspace`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization:
              `Bearer ${localStorage.getItem('token')}`,
          },
          body: JSON.stringify(snapshot),
        }
      );

      if (response.status === 401) {
        logout();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || 'Failed to save workspace.'
        );
      }

      setSavedDraft({ html: data.workspace.html, css: data.workspace.css });
      setLastSaved(data.workspace.updated_at);
      setSuccess('Workspace saved successfully.');

      if (shouldDeploy) {
        const deployResponse = await fetch(`${API_BASE_URL}/deploy`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
          },
        });
        if (deployResponse.status === 401) {
          logout();
          return;
        }
        const result = await deployResponse.json();
        if (!deployResponse.ok) {
          throw new Error(result.error || 'Deployment request failed.');
        }
        setDeployment(result);
        setSelectedId(result.deploymentId ?? null);
        setSection(2);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
      setDeploying(false);
    }
  }

  if (!user) {
    return <Navigate to="/signin" replace />;
  }

  let statusLabel = 'Saved';

  if (loading) {
    statusLabel = 'Loading workspace...';
  } else if (loadFailed) {
    statusLabel = 'Loading failed';
  } else if (deploying) {
    statusLabel = 'Requesting build...';
  } else if (saving) {
    statusLabel = 'Saving...';
  } else if (isDirty) {
    statusLabel = 'Unsaved draft';
  }

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: '#0b1120',
        color: '#e2e8f0',
        display: 'flex',
        flexDirection: {
          xs: 'column',
          md: 'row',
        },
      }}
    >
      <CssBaseline />

      <style>
        {`
          body {
            margin: 0;
            display: block !important;
          }

          #root {
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
            text-align: left !important;
          }
        `}
      </style>

      {/* Sidebar */}
      <Box
        component="nav"
        sx={{
          width: { xs: '100%', md: 240 },
          flexShrink: 0,
          bgcolor: '#111827',
          p: 3,
          borderRight: '1px solid #263247',
        }}
      >
        <Typography
          variant="h5"
          fontWeight={800}
          color="#60a5fa"
        >
          PipelineLab
        </Typography>

        <Typography
          variant="caption"
          color="#94a3b8"
        >
          CI/CD learning workspace
        </Typography>

        <Stack spacing={1} sx={{ mt: 4 }}>
          {sections.map((item, index) => (
            <Button
              key={item.label}
              startIcon={item.icon}
              onClick={() => setSection(index)}
              variant={
                section === index
                  ? 'contained'
                  : 'text'
              }
              sx={{
                justifyContent: 'flex-start',
                color: '#e2e8f0',
                textTransform: 'none',
              }}
            >
              {item.label}
            </Button>
          ))}

          <Button
            startIcon={<LogoutIcon />}
            onClick={logout}
            sx={{
              justifyContent: 'flex-start',
              color: '#fca5a5',
              textTransform: 'none',
            }}
          >
            Logout
          </Button>
        </Stack>
      </Box>

      {/* Main dashboard */}
      <Box
        component="main"
        sx={{
          flex: 1,
          minWidth: 0,
          p: { xs: 2, md: 4 },
        }}
      >
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          flexWrap="wrap"
          gap={2}
          sx={{ mb: 4 }}
        >
          <Box>
            <Typography variant="h4" fontWeight={700}>
              {sections[section].label}
            </Typography>

            <Typography color="#94a3b8">
              Welcome, {user.fullName || user.email}
            </Typography>
          </Box>

          <Chip
            label={statusLabel}
            sx={{
              bgcolor: '#1e293b',
              color: loadFailed
                ? '#fca5a5'
                : isDirty
                  ? '#fbbf24'
                  : '#4ade80',
            }}
          />
        </Stack>

        {/* Website workspace */}
        {(section === 0 || section === 1) && (
          <Paper
            sx={{
              p: 3,
              bgcolor: '#111827',
              color: '#e2e8f0',
              mb: 3,
            }}
          >
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              gap={2}
            >
              <Typography variant="h6">
                Website workspace
              </Typography>

              <Button
                variant="contained"
                color="success"
                startIcon={
                  saving
                    ? <CircularProgress size={18} color="inherit" />
                    : <SaveIcon />
                }
                onClick={() => saveWorkspace(false)}
                disabled={
                  loading ||
                  saving ||
                  deploying ||
                  loadFailed ||
                  !isDirty
                }
              >
                {saving && !deploying ? 'Saving...' : 'Save Draft'}
              </Button>
              <Button
                variant="contained"
                startIcon={deploying ? <CircularProgress size={18} color="inherit" /> : <RocketLaunchIcon />}
                onClick={() => saveWorkspace(true)}
                disabled={loading || saving || deploying || loadFailed}
              >
                {deploying ? 'Requesting build...' : 'Save & Deploy'}
              </Button>
            </Stack>

            {lastSaved && (
              <Typography
                variant="caption"
                color="#94a3b8"
                sx={{ display: 'block', mt: 1 }}
              >
                Last saved:{' '}
                {new Date(lastSaved).toLocaleString()}
              </Typography>
            )}

            {error && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {error}
              </Alert>
            )}

            {success && !isDirty && (
              <Alert severity="success" sx={{ mt: 2 }}>
                {success}
              </Alert>
            )}

            {deployment && (
              <Alert severity={deployment.status === 'queued' ? 'info' : 'warning'} sx={{ mt: 2 }}>
                {deployment.message}
                <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                  Commit: {deployment.commitSha}
                </Typography>
                <Typography variant="body2">
                  Queue ID: {deployment.queueId ?? 'Not available'}
                </Typography>
                This is not a live website deployment yet.
              </Alert>
            )}

            {loading ? (
              <Stack
                alignItems="center"
                spacing={2}
                sx={{ py: 8 }}
              >
                <CircularProgress />

                <Typography color="#94a3b8">
                  Loading your personal workspace...
                </Typography>
              </Stack>
            ) : loadFailed ? (
              <Button
                variant="outlined"
                sx={{ mt: 2 }}
                onClick={() => window.location.reload()}
              >
                Retry loading workspace
              </Button>
            ) : (
              <WebsiteEditor
                draft={draft}
                onChange={updateDraft}
              />
            )}
          </Paper>
        )}

        <DeploymentMonitor
          key={user.id || user.email}
          visible={section !== 1}
          showPipeline={section === 0 || section === 2}
          showHistory={section === 0 || section === 3}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onOpenPipeline={() => setSection(2)}
          onUnauthorized={logout}
        />
      </Box>
    </Box>
  );
}
