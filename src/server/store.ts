import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {
  ProjectSchema,
  type Project,
  type SpaceType,
  type UiFocusEvent,
} from '../shared/schema.js';
import { createStarterProject } from '../shared/templates.js';

export interface ProjectSummary {
  id: string;
  name: string;
  spaceType: SpaceType;
  description: string;
  address: string;
  units: 'imperial' | 'metric';
  optionCount: number;
  activeOptionId: string;
  updatedAt: string;
}

export interface ProjectUpdatedEvent {
  project: Project;
  source: 'ui' | 'mcp' | 'system';
  toast?: string;
}

export class ProjectStore extends EventEmitter {
  readonly dataDir: string;
  private cache = new Map<string, Project>();
  private undoStack = new Map<string, Project[]>();
  private redoStack = new Map<string, Project[]>();

  constructor(dataDir?: string) {
    super();
    this.dataDir = path.resolve(
      dataDir ?? process.env.BUILDER_GRAID_DATA_DIR ?? path.join(process.cwd(), 'projects')
    );
    this.ensureInitialized();
  }

  private ensureInitialized(): void {
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.reloadFromDisk();

    if (this.cache.size === 0) {
      const starter = createStarterProject();
      this.writeProjectFile(starter);
      this.cache.set(starter.id, starter);
    }
  }

  reloadFromDisk(): void {
    this.cache.clear();
    if (!fs.existsSync(this.dataDir)) return;
    const files = fs
      .readdirSync(this.dataDir)
      .filter((f) => f.endsWith('.bgraid.json'));

    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(this.dataDir, file), 'utf-8');
        const parsed = ProjectSchema.parse(JSON.parse(raw));
        this.cache.set(parsed.id, parsed);
      } catch (err) {
        console.error(`[Builder Graid] Failed to parse project file ${file}:`, err);
      }
    }
  }

  private getFilePath(id: string): string {
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, '-');
    return path.join(this.dataDir, `${safe}.bgraid.json`);
  }

  private writeProjectFile(project: Project): void {
    const target = this.getFilePath(project.id);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(project, null, 2), 'utf-8');
    fs.renameSync(tmp, target);
  }

  listProjects(): ProjectSummary[] {
    return Array.from(this.cache.values())
      .map((p) => ({
        id: p.id,
        name: p.meta.name,
        spaceType: p.meta.spaceType ?? 'kitchen',
        description: p.meta.description,
        address: p.meta.address,
        units: p.meta.units,
        optionCount: p.options.length,
        activeOptionId: p.activeOptionId,
        updatedAt: p.meta.updatedAt,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getProject(id: string): Project | null {
    const found = this.cache.get(id);
    return found ? structuredClone(found) : null;
  }

  getDefaultProject(): Project {
    const list = this.listProjects();
    if (list.length === 0) {
      const starter = createStarterProject();
      this.saveProject(starter, 'system');
      return starter;
    }
    return this.getProject(list[0].id)!;
  }

  saveProject(
    project: Project,
    source: 'ui' | 'mcp' | 'system' = 'ui',
    toast?: string,
    recordUndo = true
  ): Project {
    const validated = ProjectSchema.parse({
      ...project,
      meta: {
        ...project.meta,
        updatedAt: new Date().toISOString(),
      },
    });

    const prev = this.cache.get(validated.id);
    if (recordUndo && prev) {
      const stack = this.undoStack.get(validated.id) ?? [];
      stack.push(structuredClone(prev));
      if (stack.length > 35) stack.shift();
      this.undoStack.set(validated.id, stack);
      this.redoStack.set(validated.id, []);
    }

    this.writeProjectFile(validated);
    this.cache.set(validated.id, validated);

    const payload: ProjectUpdatedEvent = {
      project: structuredClone(validated),
      source,
      toast,
    };
    this.emit('project_updated', payload);
    return structuredClone(validated);
  }

  deleteProject(id: string): boolean {
    if (!this.cache.has(id)) return false;
    this.cache.delete(id);
    this.undoStack.delete(id);
    this.redoStack.delete(id);
    const filePath = this.getFilePath(id);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    this.emit('project_deleted', { projectId: id });
    return true;
  }

  undo(projectId: string): Project | null {
    const stack = this.undoStack.get(projectId);
    const current = this.cache.get(projectId);
    if (!stack || stack.length === 0 || !current) return null;
    const prev = stack.pop()!;
    const redo = this.redoStack.get(projectId) ?? [];
    redo.push(structuredClone(current));
    this.redoStack.set(projectId, redo);
    return this.saveProject(prev, 'ui', 'Undid last change', false);
  }

  redo(projectId: string): Project | null {
    const stack = this.redoStack.get(projectId);
    const current = this.cache.get(projectId);
    if (!stack || stack.length === 0 || !current) return null;
    const next = stack.pop()!;
    const undo = this.undoStack.get(projectId) ?? [];
    undo.push(structuredClone(current));
    this.undoStack.set(projectId, undo);
    return this.saveProject(next, 'ui', 'Redid change', false);
  }

  canUndo(projectId: string): boolean {
    return (this.undoStack.get(projectId)?.length ?? 0) > 0;
  }

  canRedo(projectId: string): boolean {
    return (this.redoStack.get(projectId)?.length ?? 0) > 0;
  }

  emitUiFocus(event: UiFocusEvent): void {
    this.emit('ui_focus', event);
  }
}
