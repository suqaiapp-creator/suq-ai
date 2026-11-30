// Walm Project Map — 1.0.0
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
      errors.push({ path: current.path, reason: 'directory_listing_failed' });
      continue;
    }
    if (result.truncated !== false) limits.add('directory_truncated_or_unknown');
    for (const item of result.entries) {
      if (!item || !['file', 'dir'].includes(item.type) || item.submodule_git_url || typeof item.name !== 'string' || !item.name || item.name.includes('/')) continue;
      const expected = current.path ? `${current.path}/${item.name}` : item.name;
      if (item.path !== expected || !safePath(expected) || seen.has(expected)) continue;
      if (entries.length >= maxEntries) { limits.add('entry_limit'); break; }
      seen.add(expected);
      const depth = current.depth + 1;
      entries.push({ name: item.name, path: expected, type: item.type, depth });
      if (item.type === 'dir') {
        if (depth < maxDepth) queue.push({ path: expected, depth });
        else limits.add('depth_limit');
      }
    }
  }
  return {
    version: '1.0.0', path, entries, requests,
    files: entries.filter(item => item.type === 'file').length,
    directories: entries.filter(item => item.type === 'dir').length,
    complete: limits.size === 0 && errors.length === 0 && queue.length === 0,
    limits: [...limits], errors, duration_ms: Date.now() - started,
    scope: { maxDepth, maxEntries, maxRequests },
    note: 'Directory metadata only. Results may span different commits if the listing adapter uses a moving branch.'
  };
}
