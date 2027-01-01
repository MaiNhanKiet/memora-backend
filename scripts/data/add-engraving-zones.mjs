#!/usr/bin/env node
// Adds the extra engraving places of a ring to the variants that are in a MEMORA system, through the public API.
// The folder holds one <template code>_ENGRAVE_ZONES.glb for each ring: two surfaces of 8.5 × 2 mm, on the right
// side of the band outside and inside, which follow the ring size and the measures of a Custom band.
//
//   node scripts/data/add-engraving-zones.mjs <folder>                    say what would change, write nothing
//   node scripts/data/add-engraving-zones.mjs <folder> --apply            change http://localhost:3000/api/v1
//   ... --apply --api=https://host/api/v1 --allow-host=host               change another system
//   ... --remove                                                          take the places away again
//
// Environment: LOAD_MANAGER_EMAIL, LOAD_MANAGER_PASSWORD. Variants that have the places are left alone, so running
// it again is safe and goes on where it stopped. A variant somebody saves meanwhile is refused, not overwritten.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Api } from './api.mjs';
import { nodesOf } from './ring-models.mjs';

const LOCAL_API = 'http://localhost:3000/api/v1';
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const SUFFIX = '_ENGRAVE_ZONES.glb';
const AT_ONCE = 4;
/** The workshop engraves both at one size, so a customer cannot change it. */
const PLACES = [
  { code: 'SHOULDER_RIGHT', node: 'ENGRAVE_SHOULDER_RIGHT' },
  { code: 'INNER_BAND', node: 'ENGRAVE_INNER_BAND' },
].map((place) => ({
  ...place,
  types: ['SOUNDWAVE', 'TEXT'],
  ar_target: false,
  size_mm: [8.5, 2],
  max_chars: 11,
}));
const CODES = PLACES.map(({ code }) => code);

function ringFiles(folder) {
  const names = readdirSync(folder).filter((name) => name.endsWith(SUFFIX));
  if (names.length === 0)
    throw new Error(`Không có file *${SUFFIX} trong thư mục`);
  return names.map((name) => {
    const file = join(folder, name);
    const nodes = nodesOf(file);
    const missing = PLACES.filter(({ node }) => !nodes.includes(node));
    if (missing.length > 0)
      throw new Error(
        `${name} thiếu ${missing.map(({ node }) => node).join(', ')}`,
      );
    return { code: name.slice(0, -SUFFIX.length), name, file };
  });
}

/** What the zones of a variant become, or nothing when they are right. */
function changed(zones, assetId, remove) {
  const isExtra = ({ code }) => CODES.includes(code);
  if (remove)
    return zones.some(isExtra)
      ? zones.filter((zone) => !isExtra(zone))
      : undefined;
  const missing = PLACES.filter(
    ({ code }) => !zones.some((zone) => zone.code === code),
  );
  // The main place of a ring stays the first.
  return missing.length > 0
    ? [
        ...zones,
        ...missing.map((place) => ({ ...place, glb_asset_id: assetId })),
      ]
    : undefined;
}

async function changeRing(
  manager,
  { code, name, file },
  { templateId, apply, remove },
) {
  const { variants } = await manager.get(
    `/admin/catalog/templates/${templateId}`,
  );
  const zonesOf = ({ geometrySpec }) => geometrySpec.engraving_zones ?? [];
  const wanted = variants.filter((variant) =>
    changed(zonesOf(variant), '', remove),
  );
  console.log(
    `${code}: ${variants.length} biến thể, ${apply ? 'đang sửa' : 'sẽ sửa'} ${wanted.length}`,
  );
  if (!apply || wanted.length === 0) return;
  const known = variants
    .flatMap(zonesOf)
    .find((zone) => CODES.includes(zone.code));
  const assetId =
    known?.glb_asset_id ??
    (await manager.upload({
      name,
      bytes: readFileSync(file),
      mimeType: 'model/gltf-binary',
      assetType: 'MODEL_3D',
      isPrivate: false,
    }));
  for (let start = 0; start < wanted.length; start += AT_ONCE) {
    await Promise.all(
      wanted.slice(start, start + AT_ONCE).map((variant) => {
        const { engraving_zones: zones = [], ...spec } = variant.geometrySpec;
        const next = changed(zones, assetId, remove);
        return manager.call(
          'PATCH',
          `/admin/catalog/variants/${variant.variantId}`,
          {
            geometrySpec: {
              ...spec,
              ...(next.length > 0 && { engraving_zones: next }),
            },
            expectedUpdatedAt: variant.updatedAt,
          },
        );
      }),
    );
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      apply: { type: 'boolean', default: false },
      remove: { type: 'boolean', default: false },
      api: { type: 'string', default: LOCAL_API },
      'allow-host': { type: 'string' },
    },
  });
  if (positionals.length !== 1)
    throw new Error(
      'Dùng: node scripts/data/add-engraving-zones.mjs <thư mục> [--apply] [--remove] [--api=<url>] [--allow-host=<host>]',
    );
  const { hostname } = new URL(values.api);
  if (!LOCAL_HOSTS.includes(hostname) && values['allow-host'] !== hostname)
    throw new Error(
      `Đây không phải máy này. Thêm --allow-host=${hostname} nếu đúng là nơi cần sửa`,
    );
  const { LOAD_MANAGER_EMAIL: email, LOAD_MANAGER_PASSWORD: password } =
    process.env;
  if (!email || !password)
    throw new Error('Thiếu LOAD_MANAGER_EMAIL hoặc LOAD_MANAGER_PASSWORD');

  const rings = ringFiles(resolve(positionals[0]));
  const manager = new Api(values.api, email, password);
  await manager.signIn();
  const templates = await manager.all('/admin/catalog/templates');
  for (const ring of rings) {
    const found = templates.find(({ code }) => code === ring.code);
    if (!found) {
      console.log(`${ring.code}: hệ thống chưa có mẫu này, bỏ qua`);
      continue;
    }
    await changeRing(manager, ring, {
      ...values,
      templateId: found.templateId,
    });
  }
  console.log(values.apply ? 'Xong.' : 'Chưa ghi gì, thêm --apply để sửa.');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
