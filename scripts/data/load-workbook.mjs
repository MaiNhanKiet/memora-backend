#!/usr/bin/env node
// Loads the first data of a MEMORA system from the Excel workbook, through the public API, the same way an
// Admin and a Manager would: accounts, settings, materials, stones, rings, prices, stock, after-sales
// services, shipper weeks, memory templates and advice documents.
//
//   node scripts/data/load-workbook.mjs <file.xlsx>                       check the file, write nothing
//   node scripts/data/load-workbook.mjs <file.xlsx> --apply               load into http://localhost:3000/api/v1
//   ... --apply --api=https://host/api/v1 --allow-host=host               load into another system
//
// Environment: LOAD_ADMIN_EMAIL, LOAD_ADMIN_PASSWORD, and LOAD_MANAGER_EMAIL, LOAD_MANAGER_PASSWORD when the
// Manager exists already. New staff get a password from IAM; it is written to a text file beside the workbook.
// With LOAD_STAFF_PASSWORD every new account except an Admin gets that one instead (demo only).
//
// It only adds what is missing. A value that differs from the workbook is reported and left alone, so running it
// again is safe and nobody's later change is lost. The person who runs it needs no database or storage key.
import { appendFileSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { Api, ApiFailure } from './api.mjs';
import {
  geometrySpec,
  readRings,
  stoneRulesOverride,
  weightOf,
} from './ring-models.mjs';
import { readData, round, SIZES } from './workbook.mjs';

const LOCAL_API = 'http://localhost:3000/api/v1';
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const PASSWORD_FILE = 'MEMORA_Mat_Khau_Nhan_Vien.txt';
const LOT_PREFIX = 'DAU-KY-';
const MIME = {
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.md': 'text/markdown',
};
const PROGRESS_EVERY = 200;
const READING_MS = 180_000;
const READING_CHECK_MS = 2_000;
const DAY_MS = 86_400_000;
const VIETNAM_MS = 7 * 3_600_000;

const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (value) =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, sorted(value[key])]),
        )
      : value;
const vnd = (amount) => `${amount.toLocaleString('vi-VN')}đ`;

class Loader {
  different = [];
  failed = [];
  #uploads = new Map();

  constructor(data, rings, admin, folder) {
    Object.assign(this, { data, rings, admin, folder, manager: null });
  }

  /** Once for each file in a run. */
  async upload(file, { name = basename(file), isPrivate = false } = {}) {
    if (!this.#uploads.has(file)) {
      const mimeType = MIME[file.slice(file.lastIndexOf('.')).toLowerCase()];
      const assetType = mimeType.startsWith('model/')
        ? 'MODEL_3D'
        : mimeType.startsWith('image/')
          ? 'IMAGE'
          : 'DOCUMENT';
      this.#uploads.set(
        file,
        await this.manager.upload({
          name,
          bytes: readFileSync(file),
          mimeType,
          assetType,
          isPrivate,
        }),
      );
    }
    return this.#uploads.get(file);
  }

  done(what, added, total) {
    console.log(`  ${what}: thêm ${added}, đã có ${total - added}`);
  }

  async staff() {
    const { base } = this.admin;
    const passwords = join(this.folder, PASSWORD_FILE);
    const { LOAD_STAFF_PASSWORD: shared } = process.env;
    this.staffIds = new Map();
    let added = 0;
    let generated = 0;
    for (const person of this.data.staff) {
      const password = person.roleCode === 'ADMIN' ? undefined : shared;
      if (password && person.roleCode === 'MANAGER')
        this.newManager ??= new Api(base, person.email, password);
      const found = (
        await this.admin.all('/admin/users', { q: person.email })
      ).find((user) => user.email?.toLowerCase() === person.email);
      if (found) {
        this.staffIds.set(person.place, found.userId ?? found.id);
        continue;
      }
      if (!password) appendFileSync(passwords, '', { mode: 0o600 }); // Fails here, not after the account exists.
      const { data } = await this.admin.call('POST', '/admin/users', {
        email: person.email,
        fullName: person.fullName,
        roleCode: person.roleCode,
        ...(password && { password }),
      });
      this.staffIds.set(person.place, data.userId);
      added += 1;
      if (password) continue;
      generated += 1;
      appendFileSync(
        passwords,
        `${person.roleCode}\t${person.email}\t${data.initialPassword}\t${base}\n`,
      );
      if (person.roleCode === 'MANAGER')
        this.newManager ??= new Api(base, person.email, data.initialPassword);
    }
    this.done('tài khoản', added, this.data.staff.length);
    if (generated > 0)
      console.log(
        `  mật khẩu đầu tiên nằm ở ${passwords}. Gửi cho từng người rồi xóa file này.`,
      );
  }

  async signInManager() {
    const { LOAD_MANAGER_EMAIL: email, LOAD_MANAGER_PASSWORD: password } =
      process.env;
    this.manager =
      email && password
        ? new Api(this.admin.base, email, password)
        : this.newManager;
    if (!this.manager)
      throw new Error(
        'Cần tài khoản Manager: đổi dòng Manager trong Excel sang "Đã chốt", hoặc đặt LOAD_MANAGER_EMAIL và LOAD_MANAGER_PASSWORD',
      );
    await this.manager.signIn();
  }

  async settings() {
    const current = new Map(
      (await this.admin.get('/admin/settings')).map((setting) => [
        setting.key,
        setting,
      ]),
    );
    let added = 0;
    for (const { key, value } of this.data.settings) {
      const now = current.get(key);
      if (now?.updatedAt) {
        if (!same(now.value, value)) this.different.push(`cấu hình ${key}`);
        continue;
      }
      if (now && same(now.value, value)) continue; // The default of the code.
      await this.admin.call('PUT', `/admin/settings/${key}`, {
        value,
        expectedUpdatedAt: null,
      });
      added += 1;
    }
    this.done('cấu hình', added, this.data.settings.length);
  }

  async materials() {
    const found = new Map(
      (await this.manager.get('/admin/catalog/materials')).map((row) => [
        row.code,
        row,
      ]),
    );
    let added = 0;
    this.materialRows = [];
    for (const material of this.data.materials) {
      const { code, name, renderColorHex, displayInfo } = material;
      let row = found.get(code);
      if (!row) {
        row = (
          await this.manager.call('POST', '/admin/catalog/materials', {
            code,
            name,
            renderColorHex,
            displayInfo,
          })
        ).data;
        added += 1;
      }
      this.materialRows.push({ ...material, id: row.materialId });
    }
    this.done('chất liệu', added, this.materialRows.length);
  }

  async stones() {
    const types = new Set(
      (await this.manager.get('/admin/catalog/gemstone-types')).map(
        (type) => type.code,
      ),
    );
    for (const type of this.data.stoneTypes)
      if (!types.has(type.code))
        await this.manager.call('POST', '/admin/catalog/gemstone-types', type);
    this.done(
      'loại đá',
      this.data.stoneTypes.filter((type) => !types.has(type.code)).length,
      this.data.stoneTypes.length,
    );

    const found = new Map(
      (await this.manager.all('/admin/catalog/gemstones')).map((row) => [
        row.sku,
        row,
      ]),
    );
    let added = 0;
    this.stoneRows = [];
    for (const stone of this.data.stones) {
      let row = found.get(stone.sku);
      if (!row) {
        const { sku, name, type, origin, shape, mm, color } = stone;
        const body = {
          sku,
          name,
          gemstoneType: type,
          origin,
          shape,
          lengthMm: mm,
          widthMm: mm,
          heightMm: round(mm * 0.6),
          color,
        };
        const glbAssetId = await this.upload(
          this.data.fileOf(`${type}_ROUND.glb`),
        );
        row = (
          await this.manager.call('POST', '/admin/catalog/gemstones', {
            ...body,
            glbAssetId,
          })
        ).data;
        added += 1;
      }
      this.stoneRows.push({ ...stone, id: row.gemstoneId });
    }
    this.done('viên đá', added, this.stoneRows.length);
  }

  async catalog() {
    const sizes = new Map(
      (await this.manager.get('/catalog/ring-sizes')).map((size) => [
        size.code,
        size.ringSizeId,
      ]),
    );
    const unknown = SIZES.filter((size) => !sizes.has(size));
    if (unknown.length > 0)
      throw new Error(`Database chưa có size ${unknown.join(', ')}`);
    const known = new Map(
      (await this.manager.all('/admin/catalog/templates')).map((row) => [
        row.code,
        row.templateId,
      ]),
    );
    this.templates = [];
    this.blanks = [];
    for (const ring of this.rings) {
      const id = known.get(ring.code) ?? (await this.createTemplate(ring));
      const { variants } = await this.manager.get(
        `/admin/catalog/templates/${id}`,
      );
      const added = await this.addVariants(ring, id, variants, sizes);
      const detail =
        added > 0
          ? await this.manager.get(`/admin/catalog/templates/${id}`)
          : { variants };
      const bySku = new Map(
        detail.variants.map((variant) => [variant.sku, variant.variantId]),
      );
      const wanted = this.wantedVariants(ring);
      for (const item of wanted)
        this.blanks.push({ ...item, id: bySku.get(item.sku) });
      this.templates.push({ ring, id });
      this.done(ring.code, added, wanted.length);
    }
  }

  wantedVariants(ring) {
    return ring.geometries.flatMap((geometry) =>
      this.materialRows.flatMap((material) =>
        SIZES.map((size) => ({
          geometry,
          material,
          size,
          sku: `${ring.code}-${geometry.code}-${material.sku}-${size}`,
          stock: geometry.stock[material.code]?.[size] ?? 0,
        })),
      ),
    );
  }

  async createTemplate(ring) {
    const galleryAssetIds = [];
    for (const image of ring.images)
      galleryAssetIds.push(await this.upload(image));
    const { data } = await this.manager.call(
      'POST',
      '/admin/catalog/templates',
      {
        code: ring.code,
        name: ring.name,
        description: ring.description,
        galleryAssetIds,
        glbAssetId: await this.upload(ring.geometries[0].file),
        geometrySchema: ring.schema,
        stoneRules: ring.stoneRules,
      },
    );
    return data.templateId;
  }

  async addVariants(ring, templateId, variants, sizes) {
    const existing = new Set(variants.map((variant) => variant.sku));
    const missing = this.wantedVariants(ring).filter(
      (item) => !existing.has(item.sku),
    );
    if (missing.length === 0) return 0;
    // One file of the engraving surface for the whole ring, also when a run adds to an older one.
    const known = variants
      .flatMap((variant) => variant.geometrySpec.engraving_zones ?? [])
      .find((zone) => zone.code === 'INNER_TEXT');
    const textAssetId =
      known?.glb_asset_id ??
      (ring.textFile ? await this.upload(ring.textFile) : null);
    for (const geometry of ring.geometries) {
      const items = missing.filter((item) => item.geometry === geometry);
      if (items.length === 0) continue;
      const glbAssetId = await this.upload(geometry.file);
      const override = stoneRulesOverride(ring, geometry);
      await this.manager.call('POST', '/admin/catalog/variants', {
        templateId,
        variants: items.map(({ material, size, sku }) => ({
          materialId: material.id,
          ringSizeId: sizes.get(size),
          sku,
          standardWeightG: weightOf(geometry, material, size),
          glbAssetId,
          geometrySpec: geometrySpec(
            ring,
            geometry,
            material,
            size,
            textAssetId,
          ),
          ...(override && { stoneRulesOverride: override }),
        })),
      });
    }
    return missing.length;
  }

  async prices() {
    const items = await this.manager.all('/admin/pricing/items');
    const wanted = [
      ...this.materialRows.map((item) => [
        'MATERIAL_PER_GRAM',
        'materialId',
        item.id,
        item.pricePerGramVnd,
        item.name,
      ]),
      ...this.templates.map(({ ring, id }) => [
        'TEMPLATE_LABOR_FEE',
        'ringTemplateId',
        id,
        ring.laborVnd,
        `công ${ring.code}`,
      ]),
      ...this.stoneRows.map((item) => [
        'GEMSTONE_UNIT',
        'gemstoneId',
        item.id,
        item.priceVnd,
        item.sku,
      ]),
      ...this.data.engravingFees.map((item) => [
        'ENGRAVING_FEE',
        'engravingType',
        item.type,
        item.amountVnd,
        `khắc ${item.type}`,
      ]),
    ];
    let added = 0;
    for (const [priceType, key, target, amountVnd, name] of wanted) {
      const item = items.find(
        (row) =>
          row.priceType === priceType &&
          (row.target.id === target || row.target.code === target),
      );
      const now = item?.currentPrice ?? item?.nextPrice;
      if (now) {
        if (now.amountVnd !== amountVnd)
          this.different.push(
            `giá ${name}: hệ thống ${vnd(now.amountVnd)}, Excel ${vnd(amountVnd)}`,
          );
        continue;
      }
      if (item)
        await this.manager.call('POST', '/admin/pricing/versions', {
          priceItemId: item.priceItemId,
          amountVnd,
        });
      else
        await this.manager.call('POST', '/admin/pricing/items', {
          priceType,
          [key]: target,
          amountVnd,
        });
      added += 1;
    }
    this.done('giá', added, wanted.length);
  }

  async stock() {
    const lots = new Set(
      (
        await this.manager.all('/admin/inventory/stock-lots', {
          search: LOT_PREFIX,
        })
      ).map((lot) => lot.lotCode),
    );
    const wanted = [
      ...this.stoneRows.map((stone) => ({
        lotCode: LOT_PREFIX + stone.sku,
        gemstoneId: stone.id,
        quantity: stone.stock,
      })),
      ...this.blanks.map((blank) => ({
        lotCode: LOT_PREFIX + blank.sku,
        ringVariantId: blank.id,
        quantity: blank.stock,
      })),
    ].filter((lot) => lot.quantity > 0);
    const missing = wanted.filter((lot) => !lots.has(lot.lotCode));
    for (const [index, lot] of missing.entries()) {
      if (index > 0 && index % PROGRESS_EVERY === 0)
        console.log(`  … ${index}/${missing.length} lô`);
      await this.manager.call('POST', '/admin/inventory/stock-lots', {
        ...lot,
        supplierName: 'Tồn kho đầu kỳ',
      });
    }
    this.done('lô tồn kho', missing.length, wanted.length);
  }

  async publish() {
    const active = new Set(
      (await this.manager.all('/admin/catalog/templates'))
        .filter((row) => row.isActive)
        .map((row) => row.code),
    );
    let added = 0;
    for (const { ring, id } of this.templates) {
      if (active.has(ring.code)) continue;
      try {
        await this.manager.call('PATCH', `/admin/catalog/templates/${id}`, {
          isActive: true,
        });
        added += 1;
      } catch (error) {
        if (!(error instanceof ApiFailure)) throw error;
        this.failed.push(`chưa mở bán được ${ring.code}: ${error.message}`);
      }
    }
    this.done('mẫu mở bán', added, this.templates.length);
  }

  async services() {
    const found = new Map(
      (await this.manager.get('/admin/after-sales/services')).map((row) => [
        row.code,
        row,
      ]),
    );
    let added = 0;
    for (const service of this.data.services) {
      const now = found.get(service.code);
      if (!now) {
        await this.manager.call('POST', '/admin/after-sales/services', service);
        added += 1;
      } else if (
        (now.priceVnd ?? 0) !== service.priceVnd ||
        now.durationDays !== service.durationDays
      ) {
        this.different.push(`dịch vụ ${service.code}`);
      }
    }
    this.done('dịch vụ hậu mãi', added, this.data.services.length);
  }

  async shipperWeeks() {
    const shippers = new Map(
      (await this.manager.get('/admin/fulfillment/shipper-schedules')).map(
        (row) => [row.shipperUserId, row],
      ),
    );
    const effectiveFrom = new Date(Date.now() + VIETNAM_MS + DAY_MS)
      .toISOString()
      .slice(0, 10); // Tomorrow in Vietnam.
    let added = 0;
    let known = 0;
    for (const { place, days } of this.data.shipperWeeks) {
      const id = this.staffIds.get(place);
      if (!id) {
        this.failed.push(`chưa có tài khoản của ${place}, nên chưa đặt lịch`);
        continue;
      }
      if ((shippers.get(id)?.weekly ?? []).length > 0) {
        known += 1;
        continue;
      }
      await this.manager.call(
        'PUT',
        `/admin/fulfillment/shippers/${id}/weekly-schedule`,
        { effectiveFrom, days },
      );
      added += 1;
    }
    this.done('lịch shipper', added, added + known);
  }

  async memoryTemplates() {
    const found = new Set(
      (await this.manager.get('/admin/memory/templates')).map(
        (row) => row.code,
      ),
    );
    let added = 0;
    for (const { active, preview, previewName, ...template } of this.data
      .memoryTemplates) {
      if (found.has(template.code)) continue;
      const previewAssetId = await this.upload(preview, { name: previewName });
      const { data } = await this.manager.call(
        'POST',
        '/admin/memory/templates',
        { ...template, previewAssetId },
      );
      if (data.active !== active)
        await this.manager.call(
          'PATCH',
          `/admin/memory/templates/${data.templateId}`,
          { expectedUpdatedAt: data.updatedAt, active },
        );
      added += 1;
    }
    this.done('mẫu kỷ niệm', added, this.data.memoryTemplates.length);
  }

  async documents() {
    const listed = () => this.manager.all('/admin/knowledge/documents');
    const found = new Map();
    // Newest first in the list: keep the best row of each title.
    for (const row of await listed())
      if (!found.has(row.title) || found.get(row.title).status === 'FAILED')
        found.set(row.title, row);
    const waiting = new Set();
    let added = 0;
    for (const { title, path } of this.data.documents) {
      const known = found.get(title);
      if (known && known.status !== 'FAILED') continue;
      if (known) {
        await this.manager.call(
          'POST',
          `/admin/knowledge/documents/${known.documentId}/reindex`,
        );
      } else {
        const assetId = await this.upload(path, { isPrivate: true });
        await this.manager.call('POST', '/admin/knowledge/documents', {
          title,
          assetId,
          containsNoPersonalData: true,
        });
        added += 1;
      }
      waiting.add(title);
    }
    this.done('tài liệu tư vấn', added, this.data.documents.length);

    // The advice service reads a document in the background, and only then can the chat use it.
    for (
      const end = Date.now() + READING_MS;
      waiting.size > 0;
      await sleep(READING_CHECK_MS)
    ) {
      const rows = (await listed()).filter((row) => waiting.has(row.title));
      for (const title of waiting) {
        const states = rows
          .filter((row) => row.title === title)
          .map((row) => row.status);
        if (states.includes('ACTIVE')) waiting.delete(title);
        else if (!states.includes('PROCESSING')) {
          waiting.delete(title);
          this.failed.push(
            `tài liệu "${title}" chưa đọc được, chạy lại script để thử lại`,
          );
        }
      }
      if (Date.now() > end) break;
    }
    for (const title of waiting)
      this.failed.push(
        `tài liệu "${title}" vẫn đang xử lý, xem lại ở trang quản lý tài liệu`,
      );
  }

  async run() {
    const steps = [
      ['Tài khoản nhân viên', () => this.staff()],
      ['Cấu hình', () => this.settings()],
      ['Đăng nhập Manager', () => this.signInManager()],
      [
        'Chất liệu và đá',
        async () => {
          await this.materials();
          await this.stones();
        },
      ],
      ['Mẫu nhẫn và biến thể', () => this.catalog()],
      ['Giá', () => this.prices()],
      ['Tồn kho', () => this.stock()],
      ['Mở bán', () => this.publish()],
      ['Hậu mãi', () => this.services()],
      ['Lịch shipper', () => this.shipperWeeks()],
      ['Mẫu kỷ niệm', () => this.memoryTemplates()],
      ['Tài liệu tư vấn', () => this.documents()],
    ];
    for (const [index, [name, step]] of steps.entries()) {
      console.log(`${index + 1}/${steps.length} ${name}`);
      await step();
    }
  }
}

function report(data, rings) {
  const variants =
    rings.reduce((sum, ring) => sum + ring.geometries.length, 0) *
    data.materials.length *
    SIZES.length;
  console.log(
    [
      'Sẽ nạp:',
      `  ${data.staff.length} tài khoản, ${data.settings.length} cấu hình`,
      `  ${data.materials.length} chất liệu, ${data.stoneTypes.length} loại đá, ${data.stones.length} viên đá`,
      `  ${rings.length} mẫu nhẫn, ${variants} biến thể`,
      `  ${data.services.length} dịch vụ hậu mãi, ${data.shipperWeeks.length} lịch shipper, ${data.memoryTemplates.length} mẫu kỷ niệm, ${data.documents.length} tài liệu`,
      ...data.skipped.map((line) => `Bỏ qua: ${line}`),
    ].join('\n'),
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      apply: { type: 'boolean', default: false },
      api: { type: 'string', default: LOCAL_API },
      'allow-host': { type: 'string' },
    },
  });
  if (positionals.length !== 1)
    throw new Error(
      'Dùng: node scripts/data/load-workbook.mjs <file.xlsx> [--apply] [--api=<url>] [--allow-host=<host>]',
    );
  const file = resolve(positionals[0]);
  const { hostname } = new URL(values.api);

  const data = readData(file);
  const rings = readRings(data);
  if (data.errors.length > 0)
    throw new Error(
      `File chưa nạp được, có ${data.errors.length} chỗ sai:\n${data.errors.map((line) => `  - ${line}`).join('\n')}`,
    );
  report(data, rings);
  if (!values.apply) {
    console.log('File đúng. Chưa ghi gì, thêm --apply để nạp.');
    return;
  }
  if (!LOCAL_HOSTS.includes(hostname) && values['allow-host'] !== hostname)
    throw new Error(
      `Đây không phải máy này. Thêm --allow-host=${hostname} nếu đúng là nơi cần nạp`,
    );

  const { LOAD_ADMIN_EMAIL: email, LOAD_ADMIN_PASSWORD: password } =
    process.env;
  if (!email || !password)
    throw new Error('Cần LOAD_ADMIN_EMAIL và LOAD_ADMIN_PASSWORD');
  const admin = new Api(values.api.replace(/\/$/, ''), email, password);
  await admin.signIn();
  console.log(`Nạp vào ${values.api}`);

  const loader = new Loader(data, rings, admin, dirname(file));
  await loader.run();
  if (loader.different.length > 0)
    console.log(
      `Khác với Excel, giữ nguyên trên hệ thống:\n${loader.different.map((line) => `  - ${line}`).join('\n')}`,
    );
  if (loader.failed.length > 0) {
    console.error(
      `Chưa xong:\n${loader.failed.map((line) => `  - ${line}`).join('\n')}`,
    );
    process.exitCode = 1;
  } else {
    console.log('Nạp xong.');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
