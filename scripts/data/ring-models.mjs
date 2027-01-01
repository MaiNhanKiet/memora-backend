// What the catalog must know about each ring, from the 3D files and their MANIFEST.json together with
// the workbook. Every rule of the files is checked here, before anything is written.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { round } from './workbook.mjs';

const FACE_CODES = {
  SIGNET_001_FP: 'SIGNET_FACE',
  SIGNET_002_FP: 'SIGNET_FACE',
  SIGNET_003_FP: 'SIGNET_FACE',
  BAR_001_SW: 'PLATE',
  BYPASS_001_SW: 'BYPASS_FACE',
};
const GLB_MAGIC = 0x46546c67;

/** Node names, from the JSON chunk after the 12 byte header. */
export function nodesOf(file) {
  const bytes = readFileSync(file);
  if (
    bytes.readUInt32LE(0) !== GLB_MAGIC ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    throw new Error(`${basename(file)} không phải GLB hoặc bị cụt`);
  return JSON.parse(
    bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)),
  ).nodes.flatMap((node) => (node.name ? [node.name] : []));
}

/** Position code of a slot: the name in the sheet "Ô đá". */
function groupOf(ringCode, source, node) {
  const together = (source.stone_groups ?? []).find((group) =>
    group.nodes.includes(node),
  );
  if (together) return together.code;
  if (ringCode === 'SIGNET_003_FP') return 'MAIN';
  const name = node.replace('GEM_SLOT_', '');
  return name === 'LEFT' || name === 'RIGHT' ? 'SIDE' : name;
}

/** Modelled size and allowed range of the stones of a group. */
function slotSize(source, nodes) {
  const single = source.stone_anchors.find((item) => nodes.includes(item.node));
  if (single)
    return { base: single.base_mm, min: single.min_mm, max: single.max_mm };
  const { size_mm: size } = source.stone_groups.find((item) =>
    item.nodes.includes(nodes[0]),
  );
  return { base: size, min: size, max: size };
}

export function readRings(data) {
  const { errors, files, rings, stones } = data;
  const sample = files.find((item) => item.kind === 'GLB nhẫn')?.path;
  const root =
    sample && sample.slice(0, sample.indexOf(`${sep}MEMORA_UPLOAD${sep}`));
  const manifestFile = root && join(root, 'WEB_GLB_V3', 'MANIFEST.json');
  if (!manifestFile || !existsSync(manifestFile)) {
    errors.push(
      'Không thấy WEB_GLB_V3/MANIFEST.json cạnh thư mục MEMORA_UPLOAD',
    );
    return [];
  }
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  return rings.flatMap((ring) => {
    const info = manifest.templates[ring.code];
    if (!info) {
      errors.push(`${ring.code}: không có trong MANIFEST.json`);
      return [];
    }
    return [readRing(ring, info, stones, data)];
  });
}

function readRing(ring, info, stones, { errors, fileOf }) {
  const fail = (message) => errors.push(`${ring.code}: ${message}`);
  const geometries = [];
  for (const kind of ring.kinds) {
    const source = info.variants.find((item) => item.code === kind.code);
    const file = fileOf(`${ring.code}_${kind.code}.glb`);
    if (!source || !file) {
      fail(`thiếu kiểu ${kind.code}`);
      continue;
    }
    if (source.use !== kind.usage)
      fail(`${kind.code}: loại trong Excel khác file 3D`);
    let nodes = [];
    try {
      nodes = nodesOf(file);
    } catch (error) {
      fail(error.message);
    }
    const anchors = {};
    for (const node of nodes.filter((name) => name.startsWith('GEM_SLOT_')))
      (anchors[groupOf(ring.code, source, node)] ??= []).push(node);
    const inFile = Object.entries(anchors)
      .map(([group, list]) => `${group}=${list.length}`)
      .sort()
      .join(' ');
    const inSheet = Object.entries(kind.slots)
      .map(([group, { count }]) => `${group}=${count}`)
      .sort()
      .join(' ');
    if (inFile !== inSheet)
      fail(
        `${kind.code}: ô đá trong file 3D (${inFile || 'không có'}) khác sheet Ô đá (${inSheet || 'không có'})`,
      );
    for (const [group, slot] of Object.entries(kind.slots)) {
      if (!anchors[group]) continue;
      const { min, max } = slotSize(source, anchors[group]);
      const fits = stones.some(
        (stone) =>
          slot.types.includes(stone.type) && stone.mm >= min && stone.mm <= max,
      );
      if (!fits)
        slot.fail(`chưa có viên đá nào "Đã chốt" vừa ${min}–${max} mm`);
    }
    geometries.push({ ...kind, source, file, nodes, anchors });
  }
  if (!geometries.some((item) => item.usage === 'PRESET'))
    fail('không còn kiểu bán sẵn nào, không mở bán được');
  if (!ring.limits) fail('chưa có dòng "Đã chốt" ở sheet Giới hạn custom');

  const textFile = info.text_engraving
    ? fileOf(`${ring.code}_TEXT_INNER.glb`)
    : null;
  if (textFile && !nodesOf(textFile).includes(info.text_engraving.node))
    fail(`${basename(textFile)} không có vùng khắc chữ`);
  const resize = info.custom_resize;
  return {
    ...ring,
    info,
    geometries,
    textFile,
    images: imagesOf(ring.code, fileOf),
    stoneRules: stoneRules(ring, geometries, errors),
    schema: {
      ring_type: 'CLOSED',
      zones: {
        BAND: ['width_mm', 'thickness_mm'],
        ...(resize.FACE && { FACE: ['width_mm'] }),
      },
    },
  };
}

const imagesOf = (code, fileOf) =>
  ['1-bia', '2-tu-tren', '3-phia-truoc'].map((view) =>
    fileOf(`${code}_${view}.jpg`),
  );

function stoneRules(ring, geometries, errors) {
  const groups = [
    ...new Set(geometries.flatMap((item) => Object.keys(item.anchors))),
  ];
  return Object.fromEntries(
    groups.map((group) => {
      const having = geometries.filter(
        (item) => item.anchors[group] && item.slots[group],
      );
      const counts = geometries
        .filter((item) => item.usage === 'PRESET')
        .map((item) => item.anchors[group]?.length ?? 0);
      const sizes = having.map((item) =>
        slotSize(item.source, item.anchors[group]),
      );
      const lists = new Set(
        having.map((item) => [...item.slots[group].types].sort().join()),
      );
      if (lists.size > 1)
        errors.push(
          `${ring.code}: vị trí ${group} phải cho phép cùng các loại đá ở mọi kiểu`,
        );
      const types = having[0]?.slots[group].types ?? [];
      return [
        group,
        {
          allowed_stone_types: types,
          allowed_shapes: ['ROUND'],
          min_quantity: Math.min(...counts) > 0 ? 1 : 0,
          max_quantity: Math.max(...counts),
          min_diameter_mm: Math.min(...sizes.map((size) => size.min)),
          max_diameter_mm: Math.max(...sizes.map((size) => size.max)),
          default_stone_type: types.includes('CZ') ? 'CZ' : types[0],
        },
      ];
    }),
  );
}

/** The slot count of a variant where the template allows a range, so its price counts every stone. */
export function stoneRulesOverride(ring, geometry) {
  const changes = Object.entries(ring.stoneRules).flatMap(([group, rule]) => {
    const count = geometry.anchors[group]?.length ?? 0;
    return count > 0 &&
      (rule.min_quantity !== count || rule.max_quantity !== count)
      ? [[group, { min_quantity: count, max_quantity: count }]]
      : [];
  });
  return changes.length > 0 ? Object.fromEntries(changes) : undefined;
}

export const weightOf = (geometry, material, size) =>
  round(geometry.silverG[size] * material.weightFactor);

/** The `geometrySpec` of one variant. */
export function geometrySpec(ring, geometry, material, size, textAssetId) {
  const { info, limits } = ring;
  const { BAND: band, FACE: face } = info.custom_resize;
  // The zone weights of the manifest are for silver in size 12.
  const scale =
    (geometry.silverG[size] / geometry.source.est_silver_g_by_size['12']) *
    material.weightFactor;
  const spec = {
    zones: {
      BAND: {
        width_mm: band.width_mm.base,
        thickness_mm: band.thickness_mm.base,
        weight_g: round(band.weight_g * scale),
      },
      ...(face && {
        FACE: {
          width_mm: face.width_mm.base,
          weight_g: round(face.weight_g * scale),
        },
      }),
    },
  };
  // Only a plain blank may be resized, for Custom.
  if (geometry.usage === 'CUSTOM') {
    spec.limits = {
      BAND: {
        min_width_mm: limits.width.min,
        max_width_mm: limits.width.max,
        min_thickness_mm: limits.thickness.min,
        max_thickness_mm: limits.thickness.max,
      },
      ...(face &&
        limits.face && {
          FACE: {
            min_width_mm: limits.face.min,
            max_width_mm: limits.face.max,
          },
        }),
    };
  }
  const groups = Object.keys(geometry.anchors);
  if (groups.length > 0) {
    spec.stone_anchors = geometry.anchors;
    spec.slot_base_mm = Object.fromEntries(
      groups.map((group) => [
        group,
        slotSize(geometry.source, geometry.anchors[group]).base,
      ]),
    );
  }
  if (geometry.source.blocked_pairs?.length > 0) {
    spec.blocked_pairs = geometry.source.blocked_pairs.map((pair) => ({
      groups: pair.nodes.map((node) =>
        groups.find((group) => geometry.anchors[group].includes(node)),
      ),
      blocked_mm: pair.blocked_mm,
    }));
  }
  const zones = [];
  const designated = info.designated_engraving;
  if (designated && geometry.nodes.includes(designated.node)) {
    zones.push({
      code: FACE_CODES[ring.code] ?? 'FACE',
      node: designated.node,
      types: [designated.type],
      ar_target: designated.ar_target,
      mm_per_uv: round(designated.mm_per_uv),
      default: designated.default,
      ...(designated.size_limits_mm && {
        size_limits_mm: designated.size_limits_mm,
      }),
    });
  }
  const text = info.text_engraving;
  if (text && textAssetId) {
    zones.push({
      code: 'INNER_TEXT',
      node: text.node,
      types: ['TEXT'],
      glb_asset_id: textAssetId,
      ar_target: text.ar_target,
      size_mm: [text.width_mm_by_size[size], text.size_mm[1]],
      max_chars: text.max_chars,
    });
  }
  if (zones.length > 0) spec.engraving_zones = zones;
  return spec;
}
