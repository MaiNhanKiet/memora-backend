// Turns the data workbook into checked values. Only rows with the status "Đã chốt" are loaded.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { readWorkbook } from './xlsx.mjs';

const HEADER_ROW = 4;
const DECIDED = 'Đã chốt';
const CODE = /^[A-Z0-9][A-Z0-9_-]{0,49}$/;
const SKU = /^[A-Z0-9][A-Z0-9._-]{0,79}$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SIZES = ['8', '10', '12', '13', '14', '16', '17', '20'];

const STONE_COLORS = {
  Trắng: 'WHITE',
  Đỏ: 'RED',
  'Xanh dương': 'BLUE',
  'Xanh lục': 'GREEN',
  Tím: 'PURPLE',
  Vàng: 'YELLOW',
  'Xanh nhạt': 'LIGHT_BLUE',
};
const STONE_SHAPES = { Tròn: 'ROUND' };
const SHAPE_WORDS = { ROUND: 'tròn' };
const ORIGINS = ['NATURAL', 'LAB_GROWN', 'SYNTHETIC'];
const SERVICE_TYPES = {
  'Bảo hành': 'WARRANTY',
  'Bảo dưỡng miễn phí': 'FREE_MAINTENANCE',
  'Sửa tính phí': 'PAID_MAINTENANCE',
};
const STAFF_ROLES = [
  'ADMIN',
  'MANAGER',
  'JEWELER',
  'STORE_STAFF',
  'DELIVERY_STAFF',
];
const SHIFTS = {
  'Cả ngày': 'ALL_DAY',
  Sáng: 'MORNING',
  Chiều: 'AFTERNOON',
  Nghỉ: 'OFF',
};
const WEEKDAYS = [
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
  'Chủ nhật',
];
const ENGRAVINGS = ['TEXT', 'SOUNDWAVE', 'FINGERPRINT'];

export const round = (value, digits = 2) =>
  // 12 digits first: 3.43 * 1.5 is 5.1449999… in binary, but Excel and people round it to 5.15.
  Number(
    Math.round(`${Number(value.toPrecision(12))}e${digits}`) + `e-${digits}`,
  );

export function readData(file) {
  const sheets = readWorkbook(file);
  const errors = [];
  const skipped = [];

  /** Rows below the header, with a reader by column name that notes what is wrong. */
  function table(name) {
    const rows = sheets.get(name);
    if (!rows) {
      errors.push(`Thiếu sheet "${name}"`);
      return [];
    }
    const heads = (rows[HEADER_ROW - 1] ?? []).map((head) =>
      typeof head === 'number' ? String(head) : head,
    );
    const statusAt = heads.indexOf('Trạng thái');
    const decided = [];
    let left = 0;
    rows.slice(HEADER_ROW).forEach((cells = [], index) => {
      const isEmpty = cells.every(
        (cell, at) => at === statusAt || cell === null || cell === undefined,
      );
      if (isEmpty) return;
      if (statusAt >= 0 && cells[statusAt] !== DECIDED) {
        left += 1;
        return;
      }
      const where = `${name}, dòng ${HEADER_ROW + 1 + index}`;
      const fail = (message) => {
        errors.push(`${where}: ${message}`);
        return undefined;
      };
      const at = (head) =>
        typeof head === 'number' ? head : heads.indexOf(head);
      const label = (head) =>
        typeof head === 'number' ? `cột ${head + 1}` : head;
      const raw = (head) => {
        if (at(head) < 0) return fail(`không có cột "${head}"`);
        return cells[at(head)] ?? null;
      };
      decided.push({
        fail,
        optional: (head) => (raw(head) === null ? null : String(raw(head))),
        text: (head, pattern, max = 2000) => {
          const value = raw(head);
          if (value === null || value === undefined)
            return fail(`thiếu ${label(head)}`);
          const text = String(value);
          return text.length > max || (pattern && !pattern.test(text))
            ? fail(`${label(head)} chưa đúng: ${text}`)
            : text;
        },
        number: (head, { min = 0, max = 1e12, whole = false } = {}) => {
          const value = raw(head);
          if (value === null || value === undefined)
            return fail(`thiếu ${label(head)}`);
          const ok =
            typeof value === 'number' &&
            value >= min &&
            value <= max &&
            (!whole || Number.isInteger(value));
          return ok
            ? round(value, 4)
            : fail(`${label(head)} chưa đúng: ${value}`);
        },
        pick: (head, options) => {
          const value = String(raw(head));
          const known = Array.isArray(options)
            ? options.includes(value)
            : Object.hasOwn(options, value);
          if (!known) return fail(`${label(head)} chưa đúng: ${value}`);
          return Array.isArray(options) ? value : options[value];
        },
        value: raw,
      });
    });
    if (left > 0)
      skipped.push(`${name}: ${left} dòng chưa "${DECIDED}" nên không nạp`);
    return decided;
  }
  const money = { whole: true };
  const unique = (items, key, name) => {
    const seen = new Set();
    for (const item of items) {
      if (item[key] !== undefined && seen.has(item[key]))
        errors.push(`${name}: ${item[key]} bị lặp`);
      seen.add(item[key]);
    }
    return items;
  };

  const materials = unique(
    table('Chất liệu').map((row) => ({
      code: row.text('Mã', CODE),
      name: row.text('Tên', null, 150),
      sku: row.text('Mã trong SKU', SKU, 10),
      renderColorHex: row.text('Màu hiển thị', COLOR),
      weightFactor: row.number('Hệ số nặng so với bạc', { min: 0.5, max: 3 }),
      pricePerGramVnd: row.number('Giá mỗi gram (đ)', money),
      displayInfo: {
        summary: row.text('Mô tả cho khách'),
        durability: row.number('Độ bền (1–5)', { min: 1, max: 5, whole: true }),
        weight_feel: row.text('Cảm giác nặng'),
        skin_tone_hint: row.text('Hợp tông da'),
        care_note: row.text('Cách giữ'),
      },
    })),
    'code',
    'Chất liệu',
  );

  const stoneTypes = unique(
    table('Loại đá').map((row) => ({
      code: row.text('Mã', CODE),
      name: row.text('Tên', null, 150),
      displayInfo: {
        summary: row.text('Mô tả cho khách'),
        hardness_mohs: row.text('Độ cứng (Mohs)'),
        sparkle: row.number('Độ lấp lánh (1–5)', {
          min: 1,
          max: 5,
          whole: true,
        }),
        care_note: row.text('Cách giữ'),
        skin_tone_hints: Object.fromEntries(
          (row.optional('Hợp tông da theo màu đá') ?? '')
            .split(';')
            .filter((part) => part.trim() !== '')
            .map((part) => {
              const [color, ...hint] = part.split(':');
              if (
                !Object.values(STONE_COLORS).includes(color.trim()) ||
                hint.length === 0
              )
                row.fail(`tông da chưa đúng: ${part.trim()}`);
              return [color.trim(), hint.join(':').trim()];
            }),
        ),
      },
    })),
    'code',
    'Loại đá',
  );
  const typeByCode = new Map(stoneTypes.map((type) => [type.code, type]));

  const stones = unique(
    table('Đá').flatMap((row) => {
      const typeCode = row.text('Loại đá', CODE);
      const type = typeByCode.get(typeCode);
      if (!type) {
        row.fail(`loại đá ${typeCode} chưa "${DECIDED}" ở sheet Loại đá`);
        return [];
      }
      const mm = row.number('Đường kính (mm)', { min: 0.5, max: 20 });
      const shape = row.pick('Dạng', STONE_SHAPES);
      return [
        {
          sku: row.text('SKU', SKU),
          type: typeCode,
          name: `${type.name} ${SHAPE_WORDS[shape]} ${mm} ly`,
          mm,
          shape,
          color: row.pick('Màu', STONE_COLORS),
          origin: row.pick('Nguồn gốc', ORIGINS),
          priceVnd: row.number('Giá mỗi viên (đ)', money),
          stock: row.number('Tồn kho (viên)', { max: 100_000, whole: true }),
        },
      ];
    }),
    'sku',
    'Đá',
  );

  const rings = new Map(
    unique(
      table('Mẫu nhẫn').map((row) => ({
        code: row.text('Mã mẫu', CODE),
        name: row.text('Tên', null, 150),
        description: row.text('Mô tả cho khách'),
        laborVnd: row.number('Tiền công (đ)', money),
        kinds: [],
        limits: null,
      })),
      'code',
      'Mẫu nhẫn',
    ).map((ring) => [ring.code, ring]),
  );

  const kinds = new Map();
  for (const row of table('Kiểu nhẫn')) {
    const key = row.text('Mã kiểu', SKU);
    const kind = row.text('Kiểu', CODE);
    if (
      key === undefined ||
      kind === undefined ||
      row.pick('Dùng', { Có: true, Không: false }) !== true
    )
      continue;
    const ring = rings.get(key.slice(0, -kind.length - 1));
    if (!ring || key !== `${ring.code}-${kind}`) {
      row.fail(`mẫu của ${key} chưa "${DECIDED}" ở sheet Mẫu nhẫn`);
      continue;
    }
    if (kinds.has(key)) row.fail(`${key} bị lặp`);
    const item = {
      key,
      code: kind,
      usage: row.pick('Loại', { 'Bán sẵn': 'PRESET', 'Phôi custom': 'CUSTOM' }),
      silverG: Object.fromEntries(
        SIZES.map((size) => [size, row.number(size, { min: 0.3, max: 100 })]),
      ),
      slots: {},
      stock: {},
    };
    kinds.set(key, item);
    ring.kinds.push(item);
  }

  for (const row of table('Ô đá')) {
    const kind = kinds.get(row.text('Mã kiểu', SKU));
    if (!kind) continue; // A kind that is not used.
    const listed =
      row
        .text('Loại đá được phép')
        ?.split(',')
        .map((code) => code.trim()) ?? [];
    kind.slots[row.text('Vị trí', CODE)] = {
      count: row.number('Số viên', { min: 1, max: 200, whole: true }),
      types: listed.filter((code) => typeByCode.has(code)),
      fail: row.fail,
    };
  }

  // Header of the three measures: base, smallest, largest. "nhỏ nhất" and "lớn nhất" repeat, so by position.
  for (const row of table('Giới hạn custom')) {
    const ring = rings.get(row.text('Mã mẫu', CODE));
    if (!ring) continue;
    const range = (from) => {
      const [min, max] = [
        row.number(from, { min: 0.5, max: 30 }),
        row.number(from + 1, { min: 0.5, max: 30 }),
      ];
      if (min > max) row.fail(`khoảng ${min}–${max} bị ngược`);
      return { min, max };
    };
    ring.limits = {
      width: range(3),
      thickness: range(6),
      face: row.value(9) === null ? null : range(9),
    };
  }

  const materialByCode = new Map(
    materials.map((material) => [material.code, material]),
  );
  for (const row of table('Tồn kho phôi')) {
    const kind = kinds.get(row.text('Mã kiểu', SKU));
    const material = materialByCode.get(row.text('Chất liệu', CODE));
    if (!kind || !material) continue;
    if (kind.stock[material.code])
      row.fail(`${kind.key} ${material.code} bị lặp`);
    kind.stock[material.code] = Object.fromEntries(
      SIZES.map((size) => [
        size,
        row.number(size, { max: 100_000, whole: true }),
      ]),
    );
  }

  const engravingFees = unique(
    table('Phí khắc').map((row) => ({
      type: row.pick('Mã', ENGRAVINGS),
      amountVnd: row.number('Phí mỗi lần (đ)', money),
    })),
    'type',
    'Phí khắc',
  );

  const services = unique(
    table('Hậu mãi').map((row) => {
      const serviceType = row.pick('Nhóm', SERVICE_TYPES);
      const priceVnd = row.number('Giá (đ)', money);
      if (serviceType !== 'PAID_MAINTENANCE' && priceVnd > 0)
        row.fail('dịch vụ miễn phí phải có giá 0');
      return {
        code: row.text('Mã', CODE),
        name: row.text('Dịch vụ', null, 150),
        serviceType,
        priceVnd,
        durationDays: row.number('Số ngày làm', { max: 365, whole: true }),
        priceNote: row.optional('Ghi chú giá'),
      };
    }),
    'code',
    'Hậu mãi',
  );

  const staff = unique(
    table('Tài khoản').map((row) => ({
      place: row.text('Vị trí'),
      roleCode: row.pick('Vai trò', STAFF_ROLES),
      fullName: row.text('Họ tên', null, 150),
      email: row.text('Email', EMAIL, 255)?.toLowerCase(),
    })),
    'email',
    'Tài khoản',
  );
  unique(staff, 'place', 'Tài khoản');

  const shipperWeeks = table('Lịch shipper').map((row) => ({
    place: row.text('Shipper'),
    days: WEEKDAYS.map((day, index) => ({
      weekday: index + 1,
      shift: row.pick(day, SHIFTS),
    })),
  }));

  const settings = unique(
    table('Cấu hình').map((row) => {
      let value = row.value('Giá trị');
      if (value === null) row.fail('thiếu Giá trị');
      if (typeof value === 'string' && /^[[{]/.test(value)) {
        try {
          value = JSON.parse(value);
        } catch {
          row.fail('Giá trị sai dấu ngoặc hoặc dấu nháy');
        }
      }
      return { key: row.text('Khóa'), value };
    }),
    'key',
    'Cấu hình',
  );

  const files = table('Tệp cần tải').map((row) => ({
    kind: row.text('Loại'),
    use: row.text('Dùng cho'),
    path: row.text('Đường dẫn'),
  }));
  for (const { path } of files) {
    if (path !== undefined && (!existsSync(path) || statSync(path).size === 0))
      errors.push(`Không thấy tệp ${path}`);
  }
  const fileOf = (name) => {
    const found = files.find(
      (item) => item.path && basename(item.path) === name,
    );
    if (!found) errors.push(`Tệp cần tải: không có ${name}`);
    return found?.path;
  };

  const kitFolder = files
    .find((item) => item.kind === 'Ảnh mẫu kỷ niệm')
    ?.path?.split('\\')
    .slice(0, -2)
    .join('/');
  const kit =
    kitFolder && existsSync(`${kitFolder}/manifest.json`)
      ? JSON.parse(readFileSync(`${kitFolder}/manifest.json`, 'utf8')).templates
      : [];
  const memoryTemplates = table('Mẫu kỷ niệm').flatMap((row, index) => {
    const code = row.text('Mã', CODE);
    const source = kit.find(
      (item) => item.id.toUpperCase().replaceAll('-', '_') === code,
    );
    if (!source) {
      row.fail(`không thấy ${code} trong bộ mẫu kỷ niệm`);
      return [];
    }
    const template = JSON.parse(
      readFileSync(`${kitFolder}/${source.path}`, 'utf8'),
    );
    return [
      {
        code,
        name: row.text('Tên', null, 150),
        textColor: template.fields.find((field) => field.id === 'message')
          .color,
        backgroundColor: row.text('Màu nền', COLOR),
        slots: [
          ...template.fields.map((field) => ({
            key: field.id === 'recipientName' ? 'recipient_name' : field.id,
            type: 'TEXT',
            maxLength: field.maxLength,
          })),
          ...template.layers
            .filter((layer) => layer.type === 'photo')
            .map((layer) => ({ key: layer.id, type: 'IMAGE' })),
          { key: 'voice', type: 'AUDIO' },
        ],
        sortOrder: index + 1,
        active: row.pick('Hiện cho khách', { Bật: true, Tắt: false }),
        preview: `${kitFolder}/${source.path.replace('template.json', 'thumbnail.webp')}`,
        previewName: `${source.id}.webp`,
      },
    ];
  });

  const documents = files
    .filter((item) => item.kind === 'Tài liệu tư vấn')
    .map((item) => ({ title: item.use, path: item.path }));

  return {
    errors,
    skipped,
    materials,
    stoneTypes,
    stones,
    engravingFees,
    services,
    staff,
    shipperWeeks,
    settings,
    memoryTemplates,
    documents,
    files,
    fileOf,
    rings: [...rings.values()].filter((ring) => ring.kinds.length > 0),
  };
}
