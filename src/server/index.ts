import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { analyzeOption } from '../shared/analysis.js';
import { ELEMENT_CATALOG, MEP_CATALOG } from '../shared/catalog.js';
import { compareOptions } from '../shared/diff.js';
import { generateSchedules } from '../shared/schedules.js';
import { ProjectSchema, SpaceTypeSchema, type Project, type UiFocusEvent } from '../shared/schema.js';
import {
  renderComparisonSheetSvg,
  renderElevationsSheetSvg,
  renderFloorPlanSheetSvg,
  renderMepSheetSvg,
} from '../shared/svgExport.js';
import {
  autoGenerateMep,
  createDefaultRoomShell,
  generateKitchenOption,
  getDefaultLayoutStyle,
  makeId,
  type LayoutStyle,
} from '../shared/templates.js';
import {
  buildPhotorealPrompt,
  type PhotorealStylePreset,
} from '../shared/photorealPrompt.js';
import { createBuilderGraidMcpServer } from './mcpTools.js';
import {
  DEFAULT_GEMINI_IMAGE_MODEL,
  deleteSavedRender,
  generateAndSavePhotorealRender,
  getServerGeminiApiKey,
  listSavedRenders,
  resolveRenderFilePath,
} from './photoreal.js';
import { buildStandaloneShareHtml, publishProjectToGist } from './shareExport.js';
import { ProjectStore, type ProjectUpdatedEvent } from './store.js';

export interface ServerInstance {
  app: express.Express;
  httpServer: http.Server;
  store: ProjectStore;
  port: number;
  close: () => Promise<void>;
}

export function createAppServer(options?: {
  port?: number;
  dataDir?: string;
  exportDir?: string;
}): ServerInstance {
  const port = options?.port ?? Number(process.env.PORT ?? 4310);
  const store = new ProjectStore(options?.dataDir);
  const { registry } = createBuilderGraidMcpServer(store, { exportDir: options?.exportDir });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '30mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const broadcast = (payload: unknown) => {
    const data = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  };

  store.on('project_updated', (ev: ProjectUpdatedEvent) => {
    broadcast({ type: 'project_updated', ...ev });
  });
  store.on('project_deleted', (ev: { projectId: string }) => {
    broadcast({ type: 'project_deleted', ...ev });
  });
  store.on('ui_focus', (ev: UiFocusEvent) => {
    broadcast(ev);
  });

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'connected',
        projects: store.listProjects(),
      })
    );
  });

  // ==================== REST API ====================

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'builder-graid', projects: store.listProjects().length });
  });

  app.get('/api/catalog', (_req, res) => {
    res.json({ elements: ELEMENT_CATALOG, mep: MEP_CATALOG });
  });

  // 3D Custom Appliance Model Assets (.glb / .gltf / .obj)
  const assetsDir = path.join(store.dataDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  app.post('/api/assets/upload', (req, res) => {
    try {
      const { filename, base64 } = req.body ?? {};
      if (typeof filename !== 'string' || typeof base64 !== 'string' || !base64) {
        return res.status(400).json({ error: 'Expected { filename, base64 } payload' });
      }
      const extMatch = filename.toLowerCase().match(/\.(glb|gltf|obj)$/);
      if (!extMatch) {
        return res.status(400).json({ error: 'Only .glb, .gltf, and .obj 3D model files are supported' });
      }
      const ext = extMatch[1] as 'glb' | 'gltf' | 'obj';
      const stem = path
        .basename(filename, path.extname(filename))
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'model';
      const storedName = `${stem}-${Date.now().toString(36)}.${ext}`;
      const cleanBase64 = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
      const buf = Buffer.from(cleanBase64, 'base64');
      if (buf.byteLength > 25 * 1024 * 1024) {
        return res.status(413).json({ error: '3D model exceeds 25 MB limit' });
      }
      fs.writeFileSync(path.join(assetsDir, storedName), buf);
      res.status(201).json({
        url: `/api/assets/${storedName}`,
        filename,
        storedName,
        format: ext,
        sizeBytes: buf.byteLength,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/assets/:filename', (req, res) => {
    const safe = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+\.(glb|gltf|obj)$/i.test(safe)) {
      return res.status(400).json({ error: 'Invalid asset filename' });
    }
    const target = path.join(assetsDir, safe);
    if (!fs.existsSync(target)) {
      return res.status(404).json({ error: 'Asset not found' });
    }
    const lower = safe.toLowerCase();
    if (lower.endsWith('.glb')) res.type('model/gltf-binary');
    else if (lower.endsWith('.gltf')) res.type('model/gltf+json');
    else res.type('text/plain');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(target);
  });

  // AI Photoreal Render Studio & Gallery Endpoints
  app.get('/api/render/status', (_req, res) => {
    res.json({
      configured: Boolean(getServerGeminiApiKey()),
      provider: 'gemini',
      defaultModel: DEFAULT_GEMINI_IMAGE_MODEL,
    });
  });

  app.get('/api/projects/:id/renders', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const optionId = String(req.query.optionId || project.activeOptionId);
    res.json({ renders: listSavedRenders(store.dataDir, project.id, optionId) });
  });

  app.post('/api/projects/:id/render/photoreal', async (req, res) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: 'Project not found' });
      const {
        optionId = project.activeOptionId,
        imageBase64,
        stylePreset = 'architectural',
        lightingMood = 'daylight',
        customNotes = '',
        promptOverride,
        apiKey,
        model,
      } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || !imageBase64) {
        return res.status(400).json({ error: 'Expected imageBase64 viewport capture' });
      }
      const option =
        project.options.find((o) => o.id === optionId) ?? project.options[0];
      const prompt =
        typeof promptOverride === 'string' && promptOverride.trim()
          ? promptOverride.trim()
          : buildPhotorealPrompt({
              project,
              option,
              stylePreset: stylePreset as PhotorealStylePreset,
              lightingMood: lightingMood === 'evening' ? 'evening' : 'daylight',
              customNotes: typeof customNotes === 'string' ? customNotes : '',
            });

      const saved = await generateAndSavePhotorealRender({
        dataDir: store.dataDir,
        projectId: project.id,
        optionId: option.id,
        imageBase64,
        prompt,
        stylePreset: stylePreset as PhotorealStylePreset,
        lightingMood: lightingMood === 'evening' ? 'evening' : 'daylight',
        apiKey: typeof apiKey === 'string' ? apiKey : undefined,
        model: typeof model === 'string' ? model : undefined,
      });
      res.status(201).json({ render: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/projects/:id/renders/:renderId', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const optionId = String(req.query.optionId || project.activeOptionId);
    const deleted = deleteSavedRender(store.dataDir, project.id, optionId, req.params.renderId);
    res.json({ deleted });
  });

  app.get('/api/renders/:projectId/:optionId/:filename', (req, res) => {
    const target = resolveRenderFilePath(
      store.dataDir,
      req.params.projectId,
      req.params.optionId,
      req.params.filename
    );
    if (!target) return res.status(404).json({ error: 'Render file not found' });
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(target);
  });

  app.get('/api/projects', (_req, res) => {
    res.json({ projects: store.listProjects() });
  });

  app.post('/api/projects', (req, res) => {
    try {
      const {
        name = 'Untitled Project',
        spaceType: rawSpaceType = 'kitchen',
        width,
        depth,
        ceilingHeight,
        units = 'imperial',
        address = '',
        client = '',
        layoutStyle,
      } = req.body ?? {};
      const spaceType = SpaceTypeSchema.catch('kitchen').parse(rawSpaceType);
      const now = new Date().toISOString();
      const slug =
        String(name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || makeId('proj');
      const id = store.getProject(slug) ? `${slug}-${Date.now().toString(36).slice(-4)}` : slug;

      const room = createDefaultRoomShell(
        spaceType,
        width !== undefined ? Number(width) : undefined,
        depth !== undefined ? Number(depth) : undefined,
        ceilingHeight !== undefined ? Number(ceilingHeight) : undefined
      );

      const resolvedStyle = (layoutStyle || getDefaultLayoutStyle(spaceType)) as LayoutStyle;
      const opt = generateKitchenOption(room, resolvedStyle);
      const project: Project = {
        schemaVersion: 1,
        id,
        meta: {
          name: String(name),
          spaceType,
          description: '',
          address: String(address),
          client: String(client),
          designer: 'Builder Graid Studio',
          units: units === 'metric' ? 'metric' : 'imperial',
          createdAt: now,
          updatedAt: now,
        },
        room,
        costCatalog: {},
        activeOptionId: opt.id,
        options: [opt],
      };

      const saved = store.saveProject(project, 'ui', `Created "${project.meta.name}"`);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/import', (req, res) => {
    try {
      const parsed = ProjectSchema.parse(req.body);
      const saved = store.saveProject(parsed, 'ui', `Imported "${parsed.meta.name}"`, false);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/projects/:id', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json({
      project,
      canUndo: store.canUndo(project.id),
      canRedo: store.canRedo(project.id),
    });
  });

  app.put('/api/projects/:id', (req, res) => {
    try {
      const body = req.body?.project ?? req.body;
      if (body.id !== req.params.id) {
        body.id = req.params.id;
      }
      const saved = store.saveProject(body, 'ui');
      res.json({
        project: saved,
        canUndo: store.canUndo(saved.id),
        canRedo: store.canRedo(saved.id),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/projects/:id', (req, res) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: 'Project not found' });
      const { name, description, address, client, designer } = req.body ?? {};
      if (name !== undefined) {
        const trimmed = String(name).trim();
        if (!trimmed) return res.status(400).json({ error: 'Project name cannot be empty' });
        project.meta.name = trimmed;
      }
      if (description !== undefined) project.meta.description = String(description);
      if (address !== undefined) project.meta.address = String(address);
      if (client !== undefined) project.meta.client = String(client);
      if (designer !== undefined) project.meta.designer = String(designer);
      const saved = store.saveProject(project, 'ui', `Renamed project to "${project.meta.name}"`);
      res.json({
        project: saved,
        canUndo: store.canUndo(saved.id),
        canRedo: store.canRedo(saved.id),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/projects/:id', (req, res) => {
    const ok = store.deleteProject(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Project not found' });
    res.json({ deleted: true, projects: store.listProjects() });
  });

  app.post('/api/projects/:id/undo', (req, res) => {
    const project = store.undo(req.params.id);
    if (!project) return res.status(400).json({ error: 'Nothing to undo' });
    res.json({ project, canUndo: store.canUndo(project.id), canRedo: store.canRedo(project.id) });
  });

  app.post('/api/projects/:id/redo', (req, res) => {
    const project = store.redo(req.params.id);
    if (!project) return res.status(400).json({ error: 'Nothing to redo' });
    res.json({ project, canUndo: store.canUndo(project.id), canRedo: store.canRedo(project.id) });
  });

  app.post('/api/projects/:id/options/:optionId/auto-mep', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const opt = project.options.find((o) => o.id === req.params.optionId);
    if (!opt) return res.status(404).json({ error: 'Option not found' });
    opt.mep = autoGenerateMep(project.room, opt);
    const saved = store.saveProject(project, 'ui', `Auto-generated ${opt.mep.length} MEP points`);
    res.json({ project: saved });
  });

  app.get('/api/projects/:id/options/:optionId/analysis', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const opt = project.options.find((o) => o.id === req.params.optionId);
    if (!opt) return res.status(404).json({ error: 'Option not found' });
    res.json({
      analysis: analyzeOption(project, opt),
      schedules: generateSchedules(project, opt),
    });
  });

  app.get('/api/projects/:id/compare', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const optA = project.options.find((o) => o.id === req.query.a) ?? project.options[0];
    const optB = project.options.find((o) => o.id === req.query.b) ?? project.options[1] ?? optA;
    res.json(compareOptions(project, optA, optB));
  });

  app.get('/api/projects/:id/export/svg', (req, res) => {
    const project = store.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const sheet = String(req.query.sheet ?? 'plan');
    const opt = project.options.find((o) => o.id === req.query.optionId) ?? project.options[0];
    let svg: string;
    if (sheet === 'elevations') {
      svg = renderElevationsSheetSvg(project, opt);
    } else if (sheet === 'mep') {
      svg = renderMepSheetSvg(project, opt);
    } else if (sheet === 'comparison') {
      const optB =
        project.options.find((o) => o.id === req.query.compareOptionId) ??
        project.options.find((o) => o.id !== opt.id) ??
        opt;
      svg = renderComparisonSheetSvg(project, opt, optB);
    } else {
      svg = renderFloorPlanSheetSvg(project, opt);
    }
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `inline; filename="${project.id}-${sheet}.svg"`);
    res.send(svg);
  });

  app.get('/api/projects/:id/export/share-html', (req, res) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: 'Project not found' });
      const viewRaw = String(req.query.view ?? '3d');
      const defaultView =
        viewRaw === 'plan' || viewRaw === 'elevations' || viewRaw === '3d' ? viewRaw : '3d';
      const optionsParam = typeof req.query.options === 'string' ? req.query.options : '';
      const optionIds = optionsParam
        ? optionsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const includeAnnotations = req.query.stripAnnotations !== '1';

      const html = buildStandaloneShareHtml(project, {
        optionIds,
        defaultView,
        includeAnnotations,
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${project.id}-share.html"`
      );
      res.send(html);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/projects/:id/publish-gist', async (req, res) => {
    try {
      const project = store.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: 'Project not found' });
      const {
        optionIds,
        defaultView = '3d',
        includeAnnotations = false,
        isPublic = false,
        viewerBaseUrl,
      } = req.body ?? {};
      const result = await publishProjectToGist(project, {
        optionIds: Array.isArray(optionIds) ? optionIds : undefined,
        defaultView:
          defaultView === 'plan' || defaultView === 'elevations' || defaultView === '3d'
            ? defaultView
            : '3d',
        includeAnnotations: Boolean(includeAnnotations),
        isPublic: Boolean(isPublic),
        viewerBaseUrl: typeof viewerBaseUrl === 'string' ? viewerBaseUrl : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Internal RPC endpoint used by stdio MCP bridge to route calls through the live server
  app.post('/api/mcp-rpc', async (req, res) => {
    const { tool, args } = req.body ?? {};
    if (typeof tool !== 'string') {
      return res.status(400).json({ error: 'Missing tool name' });
    }
    const result = await registry.callTool(tool, args ?? {});
    res.json(result);
  });

  // ==================== STREAMABLE HTTP MCP ENDPOINT ====================
  // Stateless Streamable HTTP MCP transport: each request gets a fresh McpServer + transport
  // backed by the shared live ProjectStore (instant WebSocket broadcast to open browser tabs!).
  app.all('/mcp', async (req, res) => {
    try {
      const { server: mcpServer } = createBuilderGraidMcpServer(store, {
        exportDir: options?.exportDir,
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      res.on('close', () => {
        transport.close().catch(() => {});
        mcpServer.close().catch(() => {});
      });
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
          id: null,
        });
      }
    }
  });

  // ==================== PRODUCTION STATIC ASSETS ====================
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get(/^(?!\/api|\/mcp|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  return {
    app,
    httpServer,
    store,
    port,
    close: () =>
      new Promise<void>((resolve) => {
        wss.close(() => {
          httpServer.close(() => resolve());
        });
      }),
  };
}

// Start directly when executed as main entry point
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server/index.ts') || process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  const instance = createAppServer();
  instance.httpServer.listen(instance.port, '127.0.0.1', () => {
    console.log(`\n  🏗️  Builder Graid Server running at http://localhost:${instance.port}`);
    console.log(`  🔌 Streamable HTTP MCP endpoint:     http://localhost:${instance.port}/mcp`);
    console.log(`  📁 Local project storage:            ${instance.store.dataDir}\n`);
  });
}
