import {
  ASSET_UPLOAD_RULES,
  UPLOADABLE_ASSET_TYPES,
  assetUploadProblem,
} from './asset.rules';
import {
  SETTINGS,
  SETTING_KEYS,
  isSettingKey,
  parseSettingValue,
  type SettingKey,
} from './settings.registry';

describe('settings registry', () => {
  it('has the 27 V3 keys, each with a default that follows its own rule', () => {
    expect(SETTING_KEYS).toHaveLength(27);
    for (const key of SETTING_KEYS) {
      expect(parseSettingValue(key, SETTINGS[key].defaultValue)).toEqual(
        SETTINGS[key].defaultValue,
      );
      expect(SETTINGS[key].description).not.toBe('');
    }
  });

  it('knows no other key, not even an inherited one', () => {
    for (const key of ['toString', '__proto__', 'DELIVERY_HOLD_HOURS', '']) {
      expect(isSettingKey(key)).toBe(false);
    }
  });

  it.each<[SettingKey, unknown]>([
    ['deposit_percent', 1],
    ['deposit_percent', 100],
    ['ai_generation_daily_limit', 0],
    ['quote_request_daily_limit', 1],
    ['quote_request_daily_limit', 100],
    ['delivery_cutoff_time', '23:59'],
    ['delivery_same_day_cutoff_time', '00:00'],
    ['ai_generation_design_limit', 0],
    ['claim_sla_days', { decision: 1, inspection: 60 }],
    ['preset_completion_days', { plain: 1, engraved: 60 }],
    ['auto_assign_work', false],
    ['unclaimed_order_days', 31],
    ['quote_response_days', 30],
    ['store_holidays', ['2027-02-05', '2028-02-29']],
    ['store_contact', { name: 'Memora', address: 'A', phone: '0900000000' }],
    ['store_contact', { name: 'Memora', address: 'A', phone: null }],
    ['custom_estimate', { ai_min_weight_g: 2.5, ai_min_labor_vnd: 0 }],
    ['delivery_fee_bands', [{ max_km: 0.5, fee_vnd: 0 }]],
  ])('accepts %s = %j', (key, value) => {
    expect(parseSettingValue(key, value)).toEqual(value);
  });

  it.each<[SettingKey, unknown]>([
    ['deposit_percent', 0],
    ['deposit_percent', 101],
    ['deposit_percent', 50.5],
    ['deposit_percent', '50'],
    ['deposit_percent', null],
    ['quote_request_daily_limit', 0],
    ['quote_request_daily_limit', 101],
    ['delivery_cutoff_time', '24:00'],
    ['delivery_cutoff_time', '9:00'],
    ['delivery_same_day_cutoff_time', '10h'],
    ['ai_generation_design_limit', 21],
    ['claim_pickup_qr_days', 0],
    ['claim_sla_days', { decision: 0, inspection: 3 }],
    ['claim_sla_days', { decision: 2 }],
    ['preset_completion_days', { plain: 0, engraved: 5 }],
    ['preset_completion_days', { plain: 3 }],
    ['auto_assign_work', 'false'],
    ['auto_assign_work', 1],
    ['unclaimed_order_days', 30],
    ['quote_response_days', 0],
    ['store_holidays', '2027-02-05'],
    ['store_holidays', ['2027-02-30']],
    ['store_holidays', ['05/02/2027']],
    ['store_holidays', ['2027-02-05', '2027-02-05']],
    ['store_contact', { name: 'Memora', address: 'A', phone: '012345678' }],
    ['store_contact', { name: 'Memora', address: ' ', phone: null }],
    ['store_contact', { name: 'Memora', address: 'A' }],
    ['custom_estimate', { ai_min_weight_g: 0, ai_min_labor_vnd: 1 }],
    ['custom_estimate', { ai_min_weight_g: 3 }],
    ['custom_estimate', { ai_min_weight_g: 3, ai_min_labor_vnd: 1, x: 1 }],
    ['custom_estimate', [3, 1]],
    ['delivery_fee_bands', []],
    ['delivery_fee_bands', {}],
    [
      'delivery_fee_bands',
      [
        { max_km: 10, fee_vnd: 0 },
        { max_km: 10, fee_vnd: 5 },
      ],
    ],
    ['delivery_fee_bands', [{ max_km: 10, fee_vnd: 0.5 }]],
    ['delivery_fee_bands', [{ max_km: 1001, fee_vnd: 0 }]],
    [
      'delivery_fee_bands',
      Array.from({ length: 11 }, (_, i) => ({ max_km: i + 1, fee_vnd: 0 })),
    ],
  ])('refuses %s = %j', (key, value) => {
    expect(parseSettingValue(key, value)).toBeUndefined();
  });
});

describe('upload rules', () => {
  const photo = {
    assetType: 'IMAGE',
    mimeType: 'image/png',
    sizeBytes: 1,
    isPrivate: true,
  };

  it('accepts every listed type up to its limit', () => {
    for (const assetType of UPLOADABLE_ASSET_TYPES) {
      const { mimeTypes, maxBytes } = ASSET_UPLOAD_RULES[assetType];
      for (const mimeType of Object.keys(mimeTypes)) {
        expect(
          assetUploadProblem({
            assetType,
            mimeType,
            sizeBytes: maxBytes,
            isPrivate: true,
          }),
        ).toBeUndefined();
        expect(
          assetUploadProblem({
            assetType,
            mimeType,
            sizeBytes: maxBytes + 1,
            isPrivate: true,
          }),
        ).toMatch(/^sizeBytes/);
      }
    }
  });

  it.each([
    [{ assetType: 'FINGERPRINT' }, /^assetType/],
    [{ assetType: 'ARTWORK' }, /^assetType/],
    [{ assetType: 'toString' }, /^assetType/],
    [{ mimeType: 'image/svg+xml' }, /^mimeType/],
    [{ mimeType: 'toString' }, /^mimeType/],
    [{ sizeBytes: 0 }, /^sizeBytes/],
    [{ sizeBytes: Number.NaN }, /^sizeBytes/],
    [
      { assetType: 'AUDIO', mimeType: 'audio/mpeg', isPrivate: false },
      /always private/,
    ],
    [
      { assetType: 'DOCUMENT', mimeType: 'application/pdf', isPrivate: false },
      /always private/,
    ],
  ])('refuses %j', (change, problem) => {
    expect(assetUploadProblem({ ...photo, ...change })).toMatch(problem);
  });

  it('lets a photo and a 3D model be public', () => {
    expect(assetUploadProblem({ ...photo, isPrivate: false })).toBeUndefined();
    expect(
      assetUploadProblem({
        assetType: 'MODEL_3D',
        mimeType: 'model/gltf-binary',
        sizeBytes: 1,
        isPrivate: false,
      }),
    ).toBeUndefined();
  });
});
