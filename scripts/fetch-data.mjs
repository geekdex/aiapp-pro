import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'src', 'data');
const PUBLIC_DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

const OPTIONAL_MODE = process.argv.includes('--optional');

/**
 * Load simple KEY=VALUE entries from .env.local / .env without overriding existing process.env.
 */
function loadLocalEnv() {
  for (const file of ['.env.local', '.env']) {
    const filePath = path.join(ROOT_DIR, file);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

loadLocalEnv();

function getApiBaseUrl() {
  const raw = process.env.API_URL;
  if (!raw || !raw.trim()) return null;
  return raw.trim().replace(/\/+$/, '');
}

function getExtApiBaseUrl(baseUrl) {
  if (!baseUrl) return null;
  if (baseUrl.includes('/api/s/')) {
    return baseUrl.replace(/\/api\/s\//, '/api/ext/');
  }
  return `${baseUrl}/ext`;
}

const API_TOKEN = (process.env.API_TOKEN || '').trim();

async function fetchJson(url, retries = 2) {
  const headers = {
    'Content-Type': 'application/json',
    ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
  };

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const json = await res.json();
      if (json.code !== 0) {
        throw new Error(`API error code ${json.code}: ${json.message || 'unknown'}`);
      }
      return json.data;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        const delay = 400 * (attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError;
}

function extractConfigString(val) {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val).trim();
  if (val && typeof val === 'object' && typeof val.value === 'string') {
    return val.value.trim();
  }
  return '';
}

function toSlimTool(tool) {
  const d = tool.data || {};
  return {
    id: tool.id,
    model_id: tool.model_id ?? 0,
    system_id: tool.system_id || 'aiapp',
    model_slug: tool.model_slug || 'tools',
    sort: tool.sort,
    data: {
      title: d.title || '',
      slug: d.slug,
      category_id: d.category_id,
      website_url: d.website_url || '',
      logo: d.logo || '',
      badge: d.badge || '',
      badgeColor: d.badgeColor,
      description: d.description || '',
    },
    created_at: tool.created_at || '',
    updated_at: tool.updated_at || '',
  };
}

function toBuildTool(tool) {
  const d = tool.data || {};
  return {
    id: tool.id,
    model_id: tool.model_id ?? 0,
    system_id: tool.system_id || 'aiapp',
    model_slug: tool.model_slug || 'tools',
    sort: tool.sort,
    data: {
      title: d.title || '',
      slug: d.slug,
      category_id: d.category_id,
      website_url: d.website_url || '',
      logo: d.logo || '',
      badge: d.badge || '',
      badgeColor: d.badgeColor,
      description: d.description || '',
      tutorial: d.tutorial,
    },
    created_at: tool.created_at || '',
    updated_at: tool.updated_at || '',
  };
}

async function fetchAllTools(baseUrl) {
  const pageSize = 100;
  const firstPage = await fetchJson(`${baseUrl}/tools?page=1&page_size=${pageSize}`);
  const firstItems = Array.isArray(firstPage?.items) ? firstPage.items : [];
  const totalPages = Math.max(1, Number(firstPage?.pagination?.total_pages) || 1);
  const total = Number(firstPage?.pagination?.total) || firstItems.length;

  console.log(`[fetch-data] Tools page 1/${totalPages} (total reported: ${total})`);

  const allItems = [...firstItems];
  const remainingPages = [];
  for (let p = 2; p <= totalPages; p++) {
    remainingPages.push(p);
  }

  // Fetch remaining pages in small concurrent batches to avoid overloading backend
  const concurrency = 4;
  for (let i = 0; i < remainingPages.length; i += concurrency) {
    const batch = remainingPages.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map((p) => fetchJson(`${baseUrl}/tools?page=${p}&page_size=${pageSize}`))
    );
    for (let j = 0; j < results.length; j++) {
      const items = Array.isArray(results[j]?.items) ? results[j].items : [];
      allItems.push(...items);
      console.log(`[fetch-data] Tools page ${batch[j]}/${totalPages} (+${items.length})`);
    }
  }

  // Deduplicate by id while preserving order
  const seen = new Set();
  const deduped = [];
  for (const item of allItems) {
    if (!item || typeof item.id === 'undefined') continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    deduped.push(item);
  }

  return deduped;
}

async function fetchCategories(baseUrl, extBaseUrl, tools) {
  // Compute counts from tools as reliable source / fallback
  const countByCat = new Map();
  for (const tool of tools) {
    const cid = tool.data?.category_id;
    if (typeof cid === 'number') {
      countByCat.set(cid, (countByCat.get(cid) || 0) + 1);
    }
  }

  // Try extension endpoint first
  if (extBaseUrl) {
    try {
      const extData = await fetchJson(`${extBaseUrl}/categories`, 1);
      if (Array.isArray(extData?.categories) && extData.categories.length > 0) {
        return extData.categories
          .map((c) => ({
            id: c.id,
            model_id: 1,
            system_id: 'aiapp',
            model_slug: 'categories',
            sort: c.sort_order,
            count: c.count ?? countByCat.get(c.id) ?? 0,
            data: {
              name: c.name,
              slug: c.slug,
              sort_order: c.sort_order,
              count: c.count ?? countByCat.get(c.id) ?? 0,
            },
          }))
          .sort((a, b) => (a.sort ?? a.id) - (b.sort ?? b.id));
      }
    } catch (err) {
      console.warn(`[fetch-data] Ext categories endpoint unavailable, falling back: ${err.message}`);
    }
  }

  const data = await fetchJson(`${baseUrl}/categories?page=1&page_size=100`);
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .map((c) => ({
      id: c.id,
      model_id: c.model_id ?? 1,
      system_id: c.system_id || 'aiapp',
      model_slug: c.model_slug || 'categories',
      sort: c.sort ?? c.data?.sort_order ?? c.id,
      count: countByCat.get(c.id) ?? c.count ?? c.data?.count ?? 0,
      data: {
        ...(c.data || {}),
        count: countByCat.get(c.id) ?? c.data?.count ?? 0,
      },
    }))
    .sort((a, b) => (a.sort ?? a.id) - (b.sort ?? b.id));
}

async function fetchSystemConfig(baseUrl) {
  try {
    const configs = await fetchJson(`${baseUrl}/configs`, 1);
    return {
      icpNo:
        extractConfigString(
          configs?.icpNo ??
            configs?.icp_no ??
            configs?.icp ??
            configs?.icpCode ??
            configs?.icp_code ??
            configs?.ICP_NO ??
            configs?.['icp-no']
        ) || undefined,
      icpUrl:
        extractConfigString(
          configs?.icpUrl ??
            configs?.icp_url ??
            configs?.icpLink ??
            configs?.icp_link ??
            configs?.ICP_URL ??
            configs?.['icp-url']
        ) || undefined,
      psbNo:
        extractConfigString(
          configs?.psbNo ??
            configs?.psb_no ??
            configs?.psb ??
            configs?.policeNo ??
            configs?.police_no ??
            configs?.gonganNo ??
            configs?.gongan_no ??
            configs?.PSB_NO ??
            configs?.['psb-no']
        ) || undefined,
      psbUrl:
        extractConfigString(
          configs?.psbUrl ??
            configs?.psb_url ??
            configs?.psbLink ??
            configs?.psb_link ??
            configs?.policeUrl ??
            configs?.police_url ??
            configs?.gonganUrl ??
            configs?.gongan_url ??
            configs?.PSB_URL ??
            configs?.['psb-url']
        ) || undefined,
      siteName:
        extractConfigString(configs?.siteName ?? configs?.site_name ?? configs?.SITE_NAME) ||
        undefined,
      siteUrl:
        extractConfigString(configs?.siteUrl ?? configs?.site_url ?? configs?.SITE_URL) ||
        undefined,
    };
  } catch (err) {
    console.warn(`[fetch-data] Config endpoint unavailable, using defaults: ${err.message}`);
    return {};
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
}

function hasExistingSnapshot() {
  return (
    fs.existsSync(path.join(DATA_DIR, 'tools.json')) &&
    fs.existsSync(path.join(DATA_DIR, 'categories.json')) &&
    fs.existsSync(path.join(PUBLIC_DATA_DIR, 'tools-index.json'))
  );
}

async function main() {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    if (OPTIONAL_MODE || hasExistingSnapshot()) {
      console.log(
        '[fetch-data] API_URL not set; skipping remote fetch' +
          (hasExistingSnapshot() ? ' (using existing snapshot).' : ' (will use mock fallback).')
      );
      return;
    }
    throw new Error(
      'API_URL environment variable is required for static build (e.g. https://foundry.algs.tech/api/s/aiapp).'
    );
  }

  // In optional mode (dev), reuse existing snapshot if already present
  if (OPTIONAL_MODE && hasExistingSnapshot()) {
    console.log('[fetch-data] Existing snapshot found; skipping fetch in dev mode.');
    return;
  }

  const start = Date.now();
  const extBaseUrl = getExtApiBaseUrl(baseUrl);
  console.log(`[fetch-data] Fetching static snapshot from ${baseUrl} ...`);

  const rawTools = await fetchAllTools(baseUrl);
  if (rawTools.length === 0) {
    throw new Error('Fetched 0 tools from API; aborting to avoid publishing empty site.');
  }

  const [categories, config] = await Promise.all([
    fetchCategories(baseUrl, extBaseUrl, rawTools),
    fetchSystemConfig(baseUrl),
  ]);

  const buildTools = rawTools.map(toBuildTool);
  const slimTools = rawTools.map(toSlimTool);
  const slimJson = JSON.stringify(slimTools);
  const versionHash = crypto.createHash('sha256').update(slimJson).digest('hex').slice(0, 12);

  const meta = {
    version: versionHash,
    totalTools: buildTools.length,
    totalCategories: categories.length,
    generatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_DATA_DIR, { recursive: true });

  writeJson(path.join(DATA_DIR, 'tools.json'), buildTools);
  writeJson(path.join(DATA_DIR, 'categories.json'), categories);
  writeJson(path.join(DATA_DIR, 'config.json'), config);
  writeJson(path.join(DATA_DIR, 'meta.json'), meta);
  fs.writeFileSync(path.join(PUBLIC_DATA_DIR, 'tools-index.json'), slimJson, 'utf8');

  const elapsed = ((Date.now() - start) / 1000).toFixed(2);
  const slimKB = (Buffer.byteLength(slimJson, 'utf8') / 1024).toFixed(1);
  console.log(
    `[fetch-data] Done in ${elapsed}s: ${buildTools.length} tools, ${categories.length} categories, tools-index.json=${slimKB} KB (v=${versionHash})`
  );
}

main().catch((err) => {
  console.error(`[fetch-data] FAILED: ${err.message}`);
  if (OPTIONAL_MODE) {
    console.warn('[fetch-data] Continuing dev startup without fresh snapshot.');
    process.exit(0);
  }
  process.exit(1);
});
