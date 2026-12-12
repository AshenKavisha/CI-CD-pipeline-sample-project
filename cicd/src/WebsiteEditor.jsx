import { validate } from './utils/validateWebsite';

import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';

import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';

import EditorWorker from "../node_modules/monaco-editor/esm/vs/editor/editor.worker.js?worker";
import HtmlWorker from "../node_modules/monaco-editor/esm/vs/language/html/html.worker.js?worker";
import CssWorker from "../node_modules/monaco-editor/esm/vs/language/css/css.worker.js?worker";

import grapesjs from 'grapesjs';
import 'grapesjs/dist/css/grapes.min.css';

self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === 'html') return new HtmlWorker();
    if (label === 'css') return new CssWorker();

    return new EditorWorker();
  },
};

loader.config({ monaco });

// Visual editor
function VisualEditor({ initial, onApply }) {
  const host = useRef(null);
  const instance = useRef(null);
  const initialRef = useRef(initial);

  useEffect(() => {
    const editor = grapesjs.init({
      container: host.current,
      height: '480px',
      width: 'auto',
      storageManager: false,
      components: initialRef.current.html,
      style: initialRef.current.css,
      allowScripts: false,

      blockManager: {
        blocks: [
          {
            id: 'heading',
            label: 'Heading',
            content: '<h2>New heading</h2>',
          },
          {
            id: 'paragraph',
            label: 'Paragraph',
            content: '<p>New paragraph</p>',
          },
          {
            id: 'button',
            label: 'Button',
            content: '<button>Click me</button>',
          },
          {
            id: 'section',
            label: 'Section',
            content:
              '<section><h2>New section</h2><p>Content</p></section>',
          },
        ],
      },
    });

    instance.current = editor;

    return () => {
      instance.current = null;
      editor.destroy();
    };
  }, []);

  function apply() {
    const editor = instance.current;

    if (editor) {
      onApply({
        html: editor.getHtml(),
        css: editor.getCss() || '',
      });
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="#94a3b8">
        Select an element to edit or delete it.
        Use the blocks panel to add elements.
        Apply your changes before saving or switching modes.
      </Typography>

      <Box ref={host} sx={{ minWidth: 0 }} />

      <Button variant="contained" onClick={apply}>
        Apply Visual Changes
      </Button>
    </Stack>
  );
}

// Main website editor
export default function WebsiteEditor({
  draft,
  onChange,
}) {
  const [mode, setMode] = useState(0);
  const [source, setSource] = useState(draft);
  const [error, setError] = useState('');

  function apply(next) {
    const issue = validate(next.html, next.css);

    setError(issue);

    if (issue) return;

    onChange(next);
    setSource(next);
  }

  function switchMode(_, value) {
    setSource(draft);
    setError('');
    setMode(value);
  }

  return (
    <Stack spacing={2} sx={{ mt: 2, minWidth: 0 }}>
      <Tabs
        value={mode}
        onChange={switchMode}
        variant="fullWidth"
        sx={{
          '& .MuiTab-root': {
            color: '#94a3b8',
          },
        }}
      >
        <Tab label="Visual Editor" />
        <Tab label="Code Editor" />
      </Tabs>

      {error && (
        <Alert severity="error">
          {error}
        </Alert>
      )}

      {mode === 0 ? (
        <VisualEditor
          initial={draft}
          onApply={apply}
        />
      ) : (
        <Stack spacing={2}>
          <Typography>HTML</Typography>

          <Editor
            height="240px"
            language="html"
            theme="vs-dark"
            value={source.html}
            onChange={(value) =>
              setSource((old) => ({
                ...old,
                html: value || '',
              }))
            }
            options={{
              minimap: { enabled: false },
              wordWrap: 'on',
            }}
          />

          <Typography>CSS</Typography>

          <Editor
            height="180px"
            language="css"
            theme="vs-dark"
            value={source.css}
            onChange={(value) =>
              setSource((old) => ({
                ...old,
                css: value || '',
              }))
            }
            options={{
              minimap: { enabled: false },
            }}
          />

          <Button
            variant="contained"
            onClick={() => apply(source)}
          >
            Apply Code Changes
          </Button>
        </Stack>
      )}

      {/* Website preview */}
      <Typography variant="h6">
        Applied website preview
      </Typography>

      <Box
        component="iframe"
        title="Website preview"
        sandbox=""
        srcDoc={`
          <!doctype html>
          <html>
            <head>
              <meta
                http-equiv="Content-Security-Policy"
                content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
              >
              <style>${draft.css}</style>
            </head>
            <body>${draft.html}</body>
          </html>
        `}
        sx={{
          width: '100%',
          height: 260,
          border: 0,
          borderRadius: 1,
          bgcolor: 'white',
        }}
      />

      <Alert severity="info">
        Apply your visual or code changes first.
        Then click Save Draft to store the applied
        website in your personal account.
        Saving a draft does not deploy the website.
      </Alert>
    </Stack>
  );
}

