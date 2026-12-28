import {
  specNodes,
  type GeometrySpec,
  type JsonIssue,
} from '../../../shared/ring-configuration';

/** Every node with this name is a stone slot, so the number of stones comes from the GLB. */
const STONE_SLOT = /^GEM_SLOT_/;

/** Without `nodeNames` the file could not be read. */
export interface GlbContent {
  readonly nodeNames?: ReadonlySet<string>;
  readonly problem?: string;
}

/**
 * What does not match between a geometry and the GLB in effect. `zoneFiles` are the files of the
 * engraving zones with their own GLB; leave them out when only the GLB of the ring changes.
 */
export function glbMismatches(
  spec: GeometrySpec,
  field: string,
  glb: GlbContent | undefined,
  zoneFiles?: ReadonlyMap<string, GlbContent>,
): JsonIssue[] {
  if (!glb?.nodeNames) return [notReadable(field)];
  const issues: JsonIssue[] = [];
  const used = new Set<string>();
  for (const { node, file, path } of specNodes(spec, field)) {
    if (file === undefined) used.add(node);
    else if (zoneFiles === undefined) continue;
    const nodeNames =
      file === undefined ? glb.nodeNames : zoneFiles?.get(file)?.nodeNames;
    if (!nodeNames) issues.push(notReadable(path));
    else if (!nodeNames.has(node)) {
      issues.push({
        code: 'NODE_NOT_IN_GLB',
        message: `${path}: tệp GLB không có node ${node}`,
        field: path,
      });
    }
  }
  for (const node of glb.nodeNames) {
    if (!STONE_SLOT.test(node) || used.has(node)) continue;
    issues.push({
      code: 'SLOT_NOT_MAPPED',
      message: `${field}.stone_anchors: chưa khai báo ổ đá ${node} của tệp GLB`,
      field: `${field}.stone_anchors`,
    });
  }
  return issues;
}

function notReadable(field: string): JsonIssue {
  return {
    code: 'GLB_NOT_READABLE',
    message: `${field}: không đọc được tệp GLB`,
    field,
  };
}
