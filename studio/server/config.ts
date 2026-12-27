import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import type { RunnerMode } from '@shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const STUDIO_ROOT = path.resolve(__dirname, '..');
export const REPO_ROOT = process.env.PPT_STUDIO_ROOT
  ? path.resolve(process.env.PPT_STUDIO_ROOT)
  : path.resolve(STUDIO_ROOT, '..');

export const CLIENT_DIST_DIR = path.join(STUDIO_ROOT, 'dist', 'client');
export const ENGINE_ROOT = path.join(REPO_ROOT, 'engine');
export const CLI_SCRIPT = path.join(REPO_ROOT, 'bin', 'ppt-studio.py');
export const WORKFLOW_TEMPLATES_ROOT = path.join(REPO_ROOT, 'workflows', 'templates');

export interface StudioFileConfig {
  port?: number;
  host?: string;
  apiToken?: string;
  projectsDir?: string;
  designProjectsDir?: string;
  templatesDir?: string;
  stockAssetsDir?: string;
  fontsDir?: string;
  archiveBackupDir?: string;
  defaultRunner?: RunnerMode;
  runner?: {
    cliCommand?: string;
    cliArgs?: string[];
    openaiBaseUrl?: string;
    openaiModel?: string;
    orcaCommand?: string;
  };
}

function loadConfigFile(): StudioFileConfig {
  const candidates = [
    process.env.PPT_STUDIO_CONFIG,
    path.join(REPO_ROOT, 'ppt-studio.config.json'),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, 'utf-8')) as StudioFileConfig;
      } catch {
        // ignore invalid user config file
      }
    }
  }
  return {};
}

export const FILE_CONFIG: StudioFileConfig = loadConfigFile();

function resolveRepoRelative(val: string | undefined, fallbackRel: string): string {
  if (!val || !val.trim()) return path.join(REPO_ROOT, fallbackRel);
  return path.isAbsolute(val) ? path.resolve(val) : path.resolve(REPO_ROOT, val);
}

export const SERVER_PORT = Number(process.env.PPT_STUDIO_PORT || FILE_CONFIG.port || 4830);
export const SERVER_HOST = String(process.env.PPT_STUDIO_HOST || FILE_CONFIG.host || '127.0.0.1');
export const API_TOKEN = String(process.env.PPT_STUDIO_API_TOKEN || FILE_CONFIG.apiToken || '').trim();

export const PROJECTS_ROOT = resolveRepoRelative(
  process.env.PPT_STUDIO_PROJECTS_DIR || FILE_CONFIG.projectsDir,
  'projects',
);
export const DESIGN_PROJECTS_ROOT = resolveRepoRelative(
  process.env.PPT_STUDIO_DESIGN_PROJECTS_DIR || FILE_CONFIG.designProjectsDir,
  'design_projects',
);
export const TOOLKITS_ASSETS_ROOT = path.join(REPO_ROOT, 'assets', 'toolkits');
export const TEMPLATES_ROOT = resolveRepoRelative(
  process.env.PPT_STUDIO_TEMPLATES_DIR || FILE_CONFIG.templatesDir,
  'templates',
);
export const STOCK_ASSETS_ROOT = (process.env.PPT_STUDIO_STOCK_DIR || FILE_CONFIG.stockAssetsDir || '').trim()
  ? resolveRepoRelative(process.env.PPT_STUDIO_STOCK_DIR || FILE_CONFIG.stockAssetsDir, '')
  : '';
export const ARCHIVE_BACKUP_ROOT = (
  process.env.PPT_STUDIO_ARCHIVE_DIR ||
  FILE_CONFIG.archiveBackupDir ||
  ''
).trim()
  ? resolveRepoRelative(process.env.PPT_STUDIO_ARCHIVE_DIR || FILE_CONFIG.archiveBackupDir, '')
  : '';

export const DEFAULT_RUNNER_MODE: RunnerMode = (() => {
  const raw = String(process.env.PPT_STUDIO_RUNNER || FILE_CONFIG.defaultRunner || 'manual').trim();
  if (raw === 'cli-agent' || raw === 'direct-api' || raw === 'orca' || raw === 'manual') {
    return raw;
  }
  return 'manual';
})();

export const ORDER_DIR_CHINESE = {
  raw: '00_客户原稿',
  assets: '01_图片素材',
  sample: '02_样稿',
  full: '03_成稿',
  revisions: '04_修改记录',
} as const;

export const ORDER_DIR_LEGACY = {
  raw: '00_raw',
  assets: 'assets',
  sample: '03_sample_p1p2',
  full: '04_full_deck',
  revisions: '05_revisions',
} as const;

export type OrderSubdirKey = keyof typeof ORDER_DIR_CHINESE;

export function pickOrderSubdir(orderDir: string, key: OrderSubdirKey): string {
  const cn = path.join(orderDir, ORDER_DIR_CHINESE[key]);
  const legacy = path.join(orderDir, ORDER_DIR_LEGACY[key]);
  if (fs.existsSync(cn)) return cn;
  if (fs.existsSync(legacy)) return legacy;
  return cn;
}

export function resolveOrderDirSafely(orderDir: string, key: OrderSubdirKey): string {
  const target = pickOrderSubdir(orderDir, key);
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function whichCommand(cmd: string): string | null {
  try {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(checker, [cmd], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 3000,
    });
    const first = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    return first || null;
  } catch {
    return null;
  }
}

let cachedPython: string | null = null;
export function resolvePython(): string {
  if (cachedPython) return cachedPython;
  if (process.env.PPT_STUDIO_PYTHON && fs.existsSync(process.env.PPT_STUDIO_PYTHON)) {
    cachedPython = process.env.PPT_STUDIO_PYTHON;
    return cachedPython;
  }
  const candidates = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
  for (const name of candidates) {
    const found = whichCommand(name);
    if (found) {
      cachedPython = found;
      return cachedPython;
    }
  }
  cachedPython = process.platform === 'win32' ? 'python' : 'python3';
  return cachedPython;
}

export function resolveCliAgentCommand(): string | null {
  const configured =
    process.env.PPT_STUDIO_CLI_AGENT || FILE_CONFIG.runner?.cliCommand || '';
  if (configured.trim()) {
    const found = fs.existsSync(configured) ? configured : whichCommand(configured);
    return found || configured.trim();
  }
  for (const name of ['claude', 'codex', 'opencode', 'agy']) {
    const found = whichCommand(name);
    if (found) return found;
  }
  return null;
}

export function resolveOrcaCommand(): string | null {
  const configured =
    process.env.ORCA_CLI_COMMAND || FILE_CONFIG.runner?.orcaCommand || 'orca';
  if (fs.existsSync(configured)) return configured;
  return whichCommand(configured);
}

export function resolveDesktopEditor(): string | null {
  if (process.env.PPT_STUDIO_EDITOR && fs.existsSync(process.env.PPT_STUDIO_EDITOR)) {
    return process.env.PPT_STUDIO_EDITOR;
  }
  if (process.platform === 'win32') {
    const winCandidates = [
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'ONLYOFFICE', 'DesktopEditors', 'DesktopEditors.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'ONLYOFFICE', 'DesktopEditors', 'DesktopEditors.exe'),
    ];
    for (const p of winCandidates) {
      if (p && fs.existsSync(p)) return p;
    }
  }
  return whichCommand('libreoffice') || whichCommand('soffice') || null;
}

export function ensureSafeTempDir(): string {
  const dir = path.join(os.tmpdir(), 'ppt-studio-tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function buildChildEnv(extra?: Record<string, string>): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
    PPT_STUDIO_ROOT: REPO_ROOT,
    PPT_STUDIO_PROJECTS_DIR: PROJECTS_ROOT,
    PPT_STUDIO_DESIGN_PROJECTS_DIR: DESIGN_PROJECTS_ROOT,
    PPT_STUDIO_TEMPLATES_DIR: TEMPLATES_ROOT,
    ...(extra || {}),
  };
}

export function getAllowedMediaRoots(): string[] {
  const roots = [REPO_ROOT, PROJECTS_ROOT, DESIGN_PROJECTS_ROOT, TEMPLATES_ROOT, TOOLKITS_ASSETS_ROOT];
  if (STOCK_ASSETS_ROOT) roots.push(STOCK_ASSETS_ROOT);
  if (ARCHIVE_BACKUP_ROOT) roots.push(ARCHIVE_BACKUP_ROOT);
  return Array.from(new Set(roots.map((r) => path.resolve(r))));
}

export function isPathInsideAllowedRoots(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  const normTarget = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  return getAllowedMediaRoots().some((root) => {
    const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
    return normTarget === normRoot || normTarget.startsWith(`${normRoot}${path.sep}`);
  });
}

export function decodeUploadFilename(originalName: string): string {
  let name = originalName || 'upload.bin';
  if (/[\x80-\xff]/.test(name) && !/[\u4e00-\u9fff]/.test(name)) {
    try {
      const converted = Buffer.from(name, 'latin1').toString('utf8');
      if (/[\u4e00-\u9fff]/.test(converted) && !converted.includes('\ufffd')) {
        name = converted;
      }
    } catch {
      // keep raw name
    }
  }
  return path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
}
