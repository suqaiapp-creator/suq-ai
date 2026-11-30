// Walm Project Dependencies — 1.2.0
// Bounded, server-side heuristic dependency discovery. No source is returned.
import { isBuiltin } from 'node:module';
import { posix } from 'node:path';
import { classifyProjectEntry } from './project-map.js';

const SOURCE = /\.(js|jsx|ts|tsx|mjs|cjs)$/;
const EXTENSIONS = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.css'];
function allowed(path) {
  try { classifyProjectEntry(path, 'file'); return true; } catch { return false; }
}

// Recognizes common literal imports only; not a JavaScript parser.
function importsOf(content) {
  const found = new Set();
  const pattern = /(?:^|\n)\s*(?:import\s+(?:[^;]*?\s+from\s+)?|export\s+[^;]*?\s+from\s+)["']([^"'\r\n]+)["']|\b(?:require|import)\s*\(\s*["']([^"'\r\n]+)["']\s*\)/g;
  for (const match of content.matchAll(pattern)) {
    const value = match[1] || match[2];
    if (value.length <= 500 && !/[\\\x00-\x1f\x7f]/.test(value)) found.add(value);
    if (found.size >= 200) return { values: [...found], limited: true };
  }
  return { values: [...found], limited: false };
}

export async function analyzeProjectDependencies({ entries, readFile, paths, maxFiles = 10, maxBytes = 100000, commitSha = null, mapCommitSha = null, rootAlias = false, targetPath = null } = {}) {
  if (typeof window !== 'undefined') throw new Error('Server only');
  if (!Array.isArray(entries) || entries.length > 1000 || typeof readFile !== 'function') throw new Error('بيانات التحليل غير صالحة.');
  if (!Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > 20 || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 200000) throw new Error('حدود التحليل غير صالحة.');
  if (commitSha !== null && (typeof commitSha !== 'string' || !/^[a-f0-9]{40}$/i.test(commitSha) || mapCommitSha !== commitSha)) throw new Error('نسخة الخريطة لا تطابق Commit المطلوب.');
  if (typeof rootAlias !== 'boolean') throw new Error('إعداد alias غير صالح.');
  const known = new Set(entries.filter(e => e?.type === 'file' && allowed(e.path)).map(e => e.path));
  if (paths !== undefined && (!Array.isArray(paths) || paths.length > 1000 || paths.some(p => !known.has(p) || !SOURCE.test(p)))) throw new Error('مسارات التحليل غير صالحة.');
  if (targetPath !== null && (typeof targetPath !== "string" || !known.has(targetPath))) throw new Error("ملف التأثير غير صالح أو غير موجود في الخريطة.");
  const candidates = [...new Set(paths ?? [...known].filter(p => SOURCE.test(p)))];
  const edges = [], external = [], unresolved = [], errors = [], scanned = [];
  const limits = new Set();
  const started = Date.now();
  let requests = 0;
  for (const path of candidates) {
    if (requests >= maxFiles) { limits.add('file_limit'); break; }
    if (Date.now() - started >= 15000) { limits.add('time_budget'); break; }
    requests++;
    try {
      const file = await readFile(path, { maxBytes, commitSha });
      if (commitSha && file?.commit_sha !== commitSha) { errors.push({ path, reason: 'commit_mismatch' }); continue; }
      if (file?.path !== path || typeof file.content !== 'string') throw new Error('Invalid response');
      if (Buffer.byteLength(file.content, 'utf8') > maxBytes) { errors.push({ path, reason: 'size_limit' }); continue; }
      const imports = importsOf(file.content);
      if (imports.limited) limits.add('import_limit');
      for (const spec of imports.values) {
        if (spec.startsWith('./') || spec.startsWith('../') || (rootAlias && spec.startsWith('@/'))) {
          const base = spec.startsWith('@/') ? posix.normalize(spec.slice(2)) : posix.normalize(posix.join(posix.dirname(path), spec));
          if (!allowed(base)) { unresolved.push({ from: path, reason: 'blocked_or_invalid_path' }); continue; }
          const matches = [...new Set([...EXTENSIONS.map(ext => base + ext), ...EXTENSIONS.slice(1).map(ext => base + '/index' + ext)])].filter(p => known.has(p));
          if (matches.length === 1) edges.push({ from: path, to: matches[0], confidence: 'path_candidate' });
          else unresolved.push({ from: path, reason: matches.length ? 'ambiguous_target' : 'target_not_in_map' });
        } else if (isBuiltin(spec)) {
          external.push({ from: path, specifier: spec, kind: 'node_builtin' });
        } else if (/^(?:node:)?[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(spec) || /^@[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(spec)) {
          external.push({ from: path, specifier: spec, kind: 'bare_specifier_unverified' });
        } else unresolved.push({ from: path, reason: 'alias_or_unsupported_specifier' });
      }
      scanned.push(path);
    } catch { errors.push({ path, reason: 'read_failed' }); }
  }
  const dependents = Object.create(null);
  for (const { from, to } of edges) (dependents[to] ||= []).push(from);
  // Reverse reachability is limited to observed edges, not a prediction of runtime effects.
  const impact = Object.create(null);
  for (const target of new Set([...Object.keys(dependents), ...(targetPath === null ? [] : [targetPath])])) {
    const visited = new Set([target]);
    const queue = [...(dependents[target] || [])];
    while (queue.length) {
      const next = queue.shift();
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(...(dependents[next] || []));
    }
    visited.delete(target);
    impact[target] = { direct: [...new Set(dependents[target] || [])].filter(p => p !== target), potential: [...visited].sort() };
  }
  // Strongly connected components of the observed graph only.
  const adjacency = new Map();
  for (const { from, to } of edges) {
    if (!adjacency.has(from)) adjacency.set(from, new Set());
    adjacency.get(from).add(to);
    if (!adjacency.has(to)) adjacency.set(to, new Set());
  }
  const indices = new Map(), low = new Map(), stack = [], active = new Set(), cycles = [];
  let index = 0;
  function visit(node) {
    indices.set(node, index); low.set(node, index++);
    stack.push(node); active.add(node);
    for (const next of adjacency.get(node)) {
      if (!indices.has(next)) { visit(next); low.set(node, Math.min(low.get(node), low.get(next))); }
      else if (active.has(next)) low.set(node, Math.min(low.get(node), indices.get(next)));
    }
    if (low.get(node) === indices.get(node)) {
      const group = []; let member;
      do { member = stack.pop(); active.delete(member); group.push(member); } while (member !== node);
      if (group.length > 1 || adjacency.get(node).has(node)) cycles.push(group.sort());
    }
  }
  for (const node of adjacency.keys()) if (!indices.has(node)) visit(node);
  const sourceCount = [...known].filter(p => SOURCE.test(p)).length;
  const impactCoverage = {
    known_source_files: sourceCount, candidate_files: candidates.length, scanned_files: scanned.length,
    unscanned_known_source_files: sourceCount - scanned.length,
    unresolved_count: unresolved.length, read_error_count: errors.length,
    scan_limits: [...limits], root_alias_enabled: rootAlias, complete: false,
    basis: 'observed_edges_only',
  };
  const impactDetails = Object.create(null);
  for (const [target, result] of Object.entries(impact)) {
    const direct = new Set(result.direct);
    impactDetails[target] = {
      target, direct: result.direct, indirect: result.potential.filter(p => !direct.has(p)),
      potential: result.potential, dependencies: [...(adjacency.get(target) || [])].sort(),
      target_scanned: scanned.includes(target),
      circular_groups: cycles.filter(group => group.includes(target)),
      review_plan: { review_files: [target, ...result.potential], test_candidates: [target, ...result.potential], tests_discovered: false, tests_executed: false },
      complete: false,
    };
  }
  return { target_path: targetPath, target_impact: targetPath === null ? null : impactDetails[targetPath], impact_details: impactDetails, circular_dependencies: cycles, circular_basis: 'observed_strongly_connected_components', impact_coverage: impactCoverage, version: '1.2.0', commit_sha: commitSha, snapshot_adapter_verified: Boolean(commitSha) && scanned.length > 0 && !errors.some(e => e.reason === 'commit_mismatch'), root_alias_enabled: rootAlias, impact, impact_basis: 'observed_reverse_edges_only', scanned, requests, candidate_count: candidates.length, edges, external, unresolved, dependents, errors, limits: [...limits], duration_ms: Date.now() - started, complete: false, scan_finished: scanned.length === candidates.length && !errors.length && !limits.size, basis: 'heuristic_literal_imports_only', note: 'Not a parser or complete dependency graph. Aliases, comments, dynamic expressions and incomplete maps can affect results. Commit matching checks adapter metadata only; root alias must be confirmed from configuration. Adapter must enforce authorization, fetch limits and commit consistency.', safety: { source_returned: false, github_write_used: false, openai_used: false } };
}
