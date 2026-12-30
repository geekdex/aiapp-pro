import { Category, PaginatedData, Tool } from '@/types';

let cachedIndex: Tool[] | null = null;
let cachedVersion: string | null = null;
let inFlightPromise: Promise<Tool[]> | null = null;

/**
 * Load the full lightweight tools index JSON once per browser session.
 * Deduplicates concurrent requests across HomeClient and SearchModal.
 */
export async function loadToolsIndex(version?: string): Promise<Tool[]> {
  const targetVersion = version || 'latest';
  if (cachedIndex && cachedVersion === targetVersion) {
    return cachedIndex;
  }
  if (inFlightPromise && cachedVersion === targetVersion) {
    return inFlightPromise;
  }

  cachedVersion = targetVersion;
  const query = version ? `?v=${encodeURIComponent(version)}` : '';
  inFlightPromise = fetch(`/data/tools-index.json${query}`)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading tools-index.json`);
      }
      const data = (await res.json()) as Tool[];
      if (Array.isArray(data)) {
        cachedIndex = data;
        return data;
      }
      return [];
    })
    .catch((err) => {
      inFlightPromise = null;
      throw err;
    });

  return inFlightPromise;
}

export function getCachedToolsIndex(version?: string): Tool[] | null {
  if (!cachedIndex) return null;
  if (version && cachedVersion !== version) return null;
  return cachedIndex;
}

export interface QueryToolsOptions {
  slug?: string;
  search?: string;
  sortBy?: 'default' | 'name' | 'newest';
  page?: number;
  pageSize?: number;
}

/**
 * Filter, sort, and paginate tools completely in the browser.
 */
export function queryToolsIndex(
  allTools: Tool[],
  categories: Category[],
  categoryMap: Record<number, string>,
  options: QueryToolsOptions = {}
): PaginatedData<Tool> {
  const page = Math.max(1, options.page || 1);
  const pageSize = Math.max(1, options.pageSize || 100);
  const slug = options.slug || 'all';
  const search = (options.search || '').trim().toLowerCase();
  const sortBy = options.sortBy || 'default';

  let categoryId: number | null = null;
  if (slug !== 'all') {
    const matchedCat = categories.find((c) => (c.data?.slug || `cat-${c.id}`) === slug);
    categoryId = matchedCat ? matchedCat.id : -1;
  }

  let filtered = allTools;
  if (categoryId !== null) {
    filtered = filtered.filter((t) => t.data?.category_id === categoryId);
  }

  if (search) {
    filtered = filtered.filter((t) => {
      const title = (t.data?.title || '').toLowerCase();
      const desc = (t.data?.description || '').toLowerCase();
      const badge = (t.data?.badge || '').toLowerCase();
      const catName = (categoryMap[t.data?.category_id] || '').toLowerCase();
      return (
        title.includes(search) ||
        desc.includes(search) ||
        badge.includes(search) ||
        catName.includes(search)
      );
    });
  }

  if (sortBy === 'name') {
    filtered = [...filtered].sort((a, b) =>
      (a.data?.title || '').localeCompare(b.data?.title || '', 'zh-CN')
    );
  } else if (sortBy === 'newest') {
    filtered = [...filtered].sort((a, b) => {
      const timeA = a.created_at ? Date.parse(a.created_at) : 0;
      const timeB = b.created_at ? Date.parse(b.created_at) : 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.id - a.id;
    });
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    pagination: {
      page: safePage,
      page_size: pageSize,
      total,
      total_pages: totalPages,
    },
  };
}
