// Walm Project Map — 1.3.0
// Server-side traversal of directory metadata using an authorized listing adapter.
const BLOCKED = new Set(['.git', '.vercel', '.next', 'node_modules', '.env', '.npmrc', '.netrc']);

function safePath(value) {
  if (typeof value !== 'string' || value.length > 500 || /[\\\x00-\x1f\x7f]/.test(value)) return false;
  if (value === '') return true;
  return value.split('/').every(part => {
    const name = part.toLowerCase();
    return part && part !== '.' && part !== '..' && !BLOCKED.has(name) && !name.startsWith('.env.') && !/\.(pem|key|p12|pfx)$/.test(name);
  });
}

// Classification is based on paths only, not file contents.
export function classifyProjectEntry(path, type) {
  if (!path || !safePath(path) || !['file', 'dir'].includes(type)) {
    throw new Error('عنصر المشروع غير صالح.');
  }
  const parts = path.split('/');
  const name = parts[parts.length - 1];
  const within = prefix => path === prefix || path.startsWith(prefix + '/');
  let area = 'other';
  if (within('app/api')) area = 'api';
  else if (within('app/admin')) area = 'admin';
  else if (within('app/dashboard')) area = 'dashboard';
  else if (within('app')) area = 'application';
  else if (within('lib/ai-employee')) area = 'ai_employee';
  else if (within('lib/supabase')) area = 'database';
  else if (within('lib')) area = 'library';
  else if (within('public')) area = 'assets';
  else if (within('components')) area = 'components';
  else if (parts.length === 1 && type === 'file' && /^(package(?:-lock)?\.json|(?:next|js|ts|vercel|eslint|postcss|tailwind)\.config\..+|jsconfig\.json|tsconfig\.json|vercel\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(name)) area = 'configuration';
  let kind = type === 'dir' ? 'directory' : 'other_file';
  if (type === 'file') {
    if (within('app') && /^page\.(js|jsx|ts|tsx)$/.test(name)) kind = 'page';
    else if (within('app') && /^route\.(js|ts)$/.test(name)) kind = 'route_handler';
    else if (within('app') && /^(layout|template|loading|error|global-error|not-found|default)\.(js|jsx|ts|tsx)$/.test(name)) kind = 'framework_component';
    else if (area === 'configuration') kind = 'configuration';
    else if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(name)) kind = 'source_code';
    else if (/\.(css|scss|sass)$/.test(name)) kind = 'stylesheet';
    else if (/\.(json|yaml|yml)$/.test(name)) kind = 'data';
    else if (/\.(md|mdx|txt)$/.test(name)) kind = 'documentation';
    else if (/\.(png|jpg|jpeg|svg|webp|gif|ico|avif)$/i.test(name)) kind = 'image';
  }
  return { area, kind };
}

function summarizeClassification(entries) {
  const areas = {};
  const kinds = {};
  for (const { area, kind } of entries) {
    areas[area] = (areas[area] || 0) + 1;
    kinds[kind] = (kinds[kind] || 0) + 1;
  }
  return { areas, kinds, basis: 'path_only' };
}

// Route candidates inferred from the App Router filesystem, not runtime routing.
function routeCandidate(entry) {
  const segments = entry.path.split('/').slice(1, -1);
  if (segments.some(part => part.startsWith('_') || part.startsWith('@') || /^\(\.{1,3}\)/.test(part))) return null;
  const visible = segments.filter(part => !/^\([^()]+\)$/.test(part));
  return { path: entry.path, route: '/' + visible.join('/'), area: entry.area };
}

function buildProjectMap(path, entries, coverage) {
  const root = { name: path.split('/').pop() || 'root', path, type: 'dir', children: [], coverage: coverage.get(path) || 'not_scanned' };
  const nodes = new Map([[path, root]]);
  const sections = {};
  const pages = [], apiRoutes = [], routeHandlers = [], unresolvedRoutes = [];
  for (const entry of entries) {
    const parent = entry.path.split('/').slice(0, -1).join('/');
    const node = { ...entry };
    if (entry.type === 'dir') {
      node.children = [];
      node.coverage = coverage.get(entry.path) || 'not_scanned';
    }
    nodes.get(parent).children.push(node);
    nodes.set(entry.path, node);
    const section = sections[entry.area] ||= { files: 0, directories: 0 };
    section[entry.type === 'dir' ? 'directories' : 'files']++;
    if (entry.kind === 'page' || entry.kind === 'route_handler') {
      const candidate = routeCandidate(entry);
      if (!candidate) unresolvedRoutes.push({ path: entry.path, reason: 'special_route_segment' });
      else if (entry.kind === 'page') pages.push(candidate);
      else {
        routeHandlers.push(candidate);
        if (entry.area === 'api') apiRoutes.push(candidate);
      }
    }
  }
  const incompleteDirectories = [...nodes.values()]
    .filter(node => node.type === 'dir' && node.coverage !== 'listed')
    .map(node => ({ path: node.path, reason: node.coverage }));
  return { tree: root, sections, pages, api_routes: apiRoutes, route_handlers: routeHandlers,
    unresolved_routes: unresolvedRoutes, incomplete_directories: incompleteDirectories,
    route_basis: 'filesystem_candidates_only' };
}

export async function exploreProject({ listDirectory, path = '', maxDepth = 3, maxEntries = 500, maxRequests = 12 } = {}) {
  if (typeof window !== 'undefined') throw new Error('Server only');
  if (typeof listDirectory !== 'function') throw new Error('محرك قراءة المجلدات مطلوب.');
  if (path === '.') path = '';
  if (!safePath(path)) throw new Error('مسار الاستكشاف غير مسموح.');
  for (const [value, limit] of [[maxDepth, 5], [maxEntries, 1000], [maxRequests, 20]]) {
    if (!Number.isInteger(value) || value < 1 || value > limit) throw new Error('حدود الاستكشاف غير صالحة.');
  }
  const started = Date.now();
  const queue = [{ path, depth: 0 }];
  const seen = new Set();
  const entries = [];
  const errors = [];
  const limits = new Set();
  const coverage = new Map();
  let requests = 0;
  while (queue.length) {
    if (requests >= maxRequests) { limits.add('request_limit'); break; }
    if (entries.length >= maxEntries) { limits.add('entry_limit'); break; }
    if (Date.now() - started >= 20000) { limits.add('time_budget'); break; }
    const current = queue.shift();
    requests++;
    let result;
    try {
      result = await listDirectory(current.path);
      if (result?.path !== current.path || !Array.isArray(result.entries)) throw new Error('Invalid directory response');
    } catch {
      coverage.set(current.path, 'listing_failed');
      errors.push({ path: current.path, reason: 'directory_listing_failed' });
      continue;
    }
    coverage.set(current.path, result.truncated === false ? 'listed' : 'truncated_or_unknown');
    if (result.truncated !== false) limits.add('directory_truncated_or_unknown');
    for (const item of result.entries) {
      if (!item || !['file', 'dir'].includes(item.type) || item.submodule_git_url || typeof item.name !== 'string' || !item.name || item.name.includes('/')) continue;
      const expected = current.path ? `${current.path}/${item.name}` : item.name;
      if (item.path !== expected || !safePath(expected) || seen.has(expected)) continue;
      if (entries.length >= maxEntries) { limits.add('entry_limit'); coverage.set(current.path, 'entry_limit'); break; }
      seen.add(expected);
      const depth = current.depth + 1;
      entries.push({ name: item.name, path: expected, type: item.type, depth, ...classifyProjectEntry(expected, item.type) });
      if (item.type === 'dir') {
        if (depth < maxDepth) queue.push({ path: expected, depth });
        else { limits.add('depth_limit'); coverage.set(expected, 'depth_limit'); }
      }
    }
  }
  return {
    version: '1.3.0', path, entries, requests,
    classification: summarizeClassification(entries),
    project_map: buildProjectMap(path, entries, coverage),
    files: entries.filter(item => item.type === 'file').length,
    directories: entries.filter(item => item.type === 'dir').length,
    complete: limits.size === 0 && errors.length === 0 && queue.length === 0,
    limits: [...limits], errors, duration_ms: Date.now() - started,
    scope: { maxDepth, maxEntries, maxRequests },
    note: 'Directory metadata only. Results may span different commits if the listing adapter uses a moving branch.'
  };
}

// Convert a recursive Git Trees response into the existing map contract.
// The caller must fetch metadata from a pinned tree SHA, never blob contents.
export function mapProjectTree({ treeResponse, path = '', maxEntries = 500 } = {}) {
  if (typeof window !== 'undefined') throw new Error('Server only');
  if (path === '.') path = '';
  if (!safePath(path)) throw new Error('مسار الاستكشاف غير مسموح.');
  if (!Number.isInteger(maxEntries) || maxEntries < 1 || maxEntries > 1000) throw new Error('حد العناصر غير صالح.');
  const started = Date.now();
  if (!Array.isArray(treeResponse?.tree) || typeof treeResponse.truncated !== 'boolean') throw new Error('استجابة شجرة GitHub غير صالحة.');
  const raw = treeResponse.tree;
  if (path && !raw.some(item => item?.path === path && item.type === 'tree' && item.mode === '040000')) throw new Error('تعذر تأكيد المجلد المطلوب في الشجرة.');
  const prefix = path ? path + '/' : '';
  const candidates = new Map();
  for (const item of raw) {
    if (!item || typeof item.path !== 'string' || !item.path.startsWith(prefix) || item.path === path || !safePath(item.path)) continue;
    const type = item.type === 'tree' && item.mode === '040000' ? 'dir' : item.type === 'blob' && ['100644', '100755'].includes(item.mode) ? 'file' : null;
    if (!type) continue;
    const relative = item.path.slice(prefix.length);
    const depth = relative.split('/').length;
    candidates.set(item.path, { name: item.path.split('/').pop(), path: item.path, type, depth, ...classifyProjectEntry(item.path, type) });
  }
  const sorted = [...candidates.values()].sort((a,b) => a.depth - b.depth || a.path.localeCompare(b.path));
  const entries = [], limits = new Set(), errors = [];
  const coverage = new Map([[path, 'listed']]);
  const directories = new Set([path]);
  if (treeResponse.truncated) limits.add('tree_truncated');
  for (const entry of sorted) {
    const parent = entry.path.split('/').slice(0,-1).join('/');
    if (!directories.has(parent)) { limits.add('missing_parent'); continue; }
    if (entries.length >= maxEntries) { limits.add('entry_limit'); break; }
    entries.push(entry);
    if (entry.type === 'dir') { directories.add(entry.path); coverage.set(entry.path, 'listed'); }
  }
  // A partial recursive response cannot certify any directory as fully listed.
  if (limits.size) for (const directory of directories) coverage.set(directory, 'truncated_or_unknown');
  return {
    version: '1.3.0', path, entries, requests: 1,
    classification: summarizeClassification(entries),
    project_map: buildProjectMap(path, entries, coverage),
    files: entries.filter(item => item.type === 'file').length,
    directories: entries.filter(item => item.type === 'dir').length,
    complete: limits.size === 0, limits: [...limits], errors,
    duration_ms: Date.now() - started, scope: { maxEntries },
    strategy: 'github_recursive_tree',
    note: 'Tree metadata only; symlinks, submodules and blocked paths excluded. Requests counts the tree fetch only.'
  };
}
