import fs from 'node:fs';
import path from 'node:path';
import { Category, PaginatedData, SystemConfig, Tool } from '@/types';
import { FALLBACK_CATEGORIES, FALLBACK_SYSTEM_CONFIG, FALLBACK_TOOLS } from '@/lib/mock-data';

const DATA_DIR = path.join(process.cwd(), 'src', 'data');

export interface SnapshotMeta {
  version: string;
  totalTools: number;
  totalCategories: number;
  generatedAt: string;
}

let cachedTools: Tool[] | null = null;
let cachedSlimTools: Tool[] | null = null;
let cachedCategories: Category[] | null = null;
let cachedConfig: SystemConfig | null = null;
let cachedMeta: SnapshotMeta | null = null;

function readJsonFile<T>(filename: string): T | null {
  const filePath = path.join(DATA_DIR, filename);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch (err) {
    console.warn(`[static-data] Failed to parse ${filename}:`, (err as Error)?.message || err);
    return null;
  }
}

function stripHeavyFields(tool: Tool): Tool {
  const d = tool.data;
  return {
    id: tool.id,
    model_id: tool.model_id,
    system_id: tool.system_id,
    model_slug: tool.model_slug,
    sort: tool.sort,
    data: {
      title: d.title,
      slug: d.slug,
      category_id: d.category_id,
      website_url: d.website_url,
      logo: d.logo,
      badge: d.badge,
      badgeColor: d.badgeColor,
      description: d.description,
    },
    created_at: tool.created_at,
    updated_at: tool.updated_at,
  };
}

export function getSnapshotMeta(): SnapshotMeta {
  if (cachedMeta) return cachedMeta;
  const meta = readJsonFile<SnapshotMeta>('meta.json');
  if (meta && meta.version) {
    cachedMeta = meta;
    return cachedMeta;
  }
  const tools = getAllToolsSync();
  const categories = getCategoriesSync();
  cachedMeta = {
    version: 'fallback',
    totalTools: tools.length,
    totalCategories: categories.length,
    generatedAt: new Date().toISOString(),
  };
  return cachedMeta;
}

export function getAllToolsSync(): Tool[] {
  if (cachedTools) return cachedTools;
  const tools = readJsonFile<Tool[]>('tools.json');
  cachedTools = tools && tools.length > 0 ? tools : FALLBACK_TOOLS;
  return cachedTools;
}

export function getAllSlimToolsSync(): Tool[] {
  if (cachedSlimTools) return cachedSlimTools;
  cachedSlimTools = getAllToolsSync().map(stripHeavyFields);
  return cachedSlimTools;
}

export function getCategoriesSync(): Category[] {
  if (cachedCategories) return cachedCategories;
  const categories = readJsonFile<Category[]>('categories.json');
  cachedCategories = categories && categories.length > 0 ? categories : FALLBACK_CATEGORIES;
  return cachedCategories;
}

export function getSystemConfigSync(): SystemConfig {
  if (cachedConfig) return cachedConfig;
  const raw = readJsonFile<SystemConfig>('config.json');
  cachedConfig = {
    icpNo: raw?.icpNo || FALLBACK_SYSTEM_CONFIG.icpNo,
    icpUrl: raw?.icpUrl || FALLBACK_SYSTEM_CONFIG.icpUrl,
    psbNo: raw?.psbNo || FALLBACK_SYSTEM_CONFIG.psbNo,
    psbUrl: raw?.psbUrl || FALLBACK_SYSTEM_CONFIG.psbUrl,
    siteName: raw?.siteName || FALLBACK_SYSTEM_CONFIG.siteName,
    siteUrl: raw?.siteUrl || FALLBACK_SYSTEM_CONFIG.siteUrl,
  };
  return cachedConfig;
}

export function getInitialToolsPage(pageSize = 100): PaginatedData<Tool> {
  const allSlim = getAllSlimToolsSync();
  const total = allSlim.length;
  return {
    items: allSlim.slice(0, pageSize),
    pagination: {
      page: 1,
      page_size: pageSize,
      total,
      total_pages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export function getToolByIdSync(id: string | number): Tool | null {
  const allTools = getAllToolsSync();
  const numericId = Number(id);
  const found = allTools.find((t) => t.id === numericId || t.data?.slug === String(id));
  return found || null;
}

export function getRelatedToolsSync(categoryId: number, currentToolId: number, limit = 4): Tool[] {
  const allSlim = getAllSlimToolsSync();
  const sameCategory = allSlim
    .filter((t) => t.data?.category_id === categoryId && t.id !== currentToolId)
    .slice(0, limit);
  if (sameCategory.length > 0) return sameCategory;
  return allSlim.filter((t) => t.id !== currentToolId).slice(0, limit);
}
