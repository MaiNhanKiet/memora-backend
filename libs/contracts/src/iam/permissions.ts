import { LEGACY_PERMISSIONS } from './legacy-permissions';

/**
 * MEMORA V3 permission catalog: the 23 codes of the IAM design document plus `audit.read`
 * (docs/plans/active/iam-v3-auth.md section 5). The IAM seed writes exactly this list.
 * A permission says what a person may do; ownership and state are checked by the owning service.
 */
export const PERMISSION_DEFINITIONS = [
  { code: 'quote.request', description: 'Gửi yêu cầu báo giá' },
  { code: 'order.create', description: 'Đặt hàng' },
  { code: 'source.manage', description: 'Quản lý My SRC' },
  { code: 'quote.assess', description: 'Kiểm tra khả thi' },
  { code: 'production.execute', description: 'Sản xuất' },
  { code: 'quote.approve', description: 'Duyệt báo giá' },
  { code: 'production.qc', description: 'Kiểm tra QC' },
  { code: 'order.manage', description: 'Quản lý đơn' },
  { code: 'fingerprint.capture', description: 'Thu vân tay' },
  { code: 'delivery.execute', description: 'Giao hàng' },
  { code: 'user.manage', description: 'Quản lý user' },
  { code: 'role.manage', description: 'Quản lý phân quyền' },
  {
    code: 'inventory.manage',
    description: 'Nhập kho, giữ vật tư, đặt phôi xưởng',
  },
  { code: 'production.assign', description: 'Giao việc cho Jeweler' },
  { code: 'delivery.manage', description: 'Quản lý lịch và chuyến giao' },
  { code: 'store.handover', description: 'Bàn giao nhẫn tại cửa hàng' },
  {
    code: 'claim.manage',
    description:
      'Quyết định ca khó sau bán: làm lại, trả hàng, hoàn tiền, tranh chấp',
  },
  { code: 'catalog.manage', description: 'Quản lý mẫu nhẫn, phôi, đá' },
  { code: 'price.manage', description: 'Quản lý bảng giá' },
  { code: 'setting.manage', description: 'Sửa cấu hình hệ thống' },
  { code: 'knowledge.manage', description: 'Quản lý tài liệu cho chatbot' },
  { code: 'order.read', description: 'Xem đơn, thanh toán, tiến độ' },
  {
    code: 'claim.intake',
    description: 'Tiếp nhận và quyết định yêu cầu sau bán thông thường',
  },
  { code: 'audit.read', description: 'Xem nhật ký hệ thống' },
] as const;

export type PermissionDefinition = (typeof PERMISSION_DEFINITIONS)[number];
export type PermissionCode = PermissionDefinition['code'];

/** V3 names. New code uses only these. */
const V3_PERMISSIONS = {
  QUOTE_REQUEST: 'quote.request',
  ORDER_CREATE: 'order.create',
  SOURCE_MANAGE: 'source.manage',
  QUOTE_ASSESS: 'quote.assess',
  PRODUCTION_EXECUTE: 'production.execute',
  QUOTE_APPROVE: 'quote.approve',
  PRODUCTION_QC: 'production.qc',
  ORDER_MANAGE: 'order.manage',
  FINGERPRINT_CAPTURE: 'fingerprint.capture',
  DELIVERY_EXECUTE: 'delivery.execute',
  USER_MANAGE: 'user.manage',
  ROLE_MANAGE: 'role.manage',
  INVENTORY_MANAGE: 'inventory.manage',
  PRODUCTION_ASSIGN: 'production.assign',
  DELIVERY_MANAGE: 'delivery.manage',
  STORE_HANDOVER: 'store.handover',
  CLAIM_MANAGE: 'claim.manage',
  CATALOG_MANAGE: 'catalog.manage',
  PRICE_MANAGE: 'price.manage',
  SETTING_MANAGE: 'setting.manage',
  KNOWLEDGE_MANAGE: 'knowledge.manage',
  ORDER_READ: 'order.read',
  CLAIM_INTAKE: 'claim.intake',
  AUDIT_READ: 'audit.read',
} as const satisfies Record<string, PermissionCode>;

/**
 * V3 names plus, until each domain moves to V3, the old names of `legacy-permissions.ts`.
 * Every value is a V3 code.
 */
export const PERMISSIONS = {
  ...LEGACY_PERMISSIONS,
  ...V3_PERMISSIONS,
} as const;

export const SYSTEM_ROLE_CODES = [
  'CUSTOMER',
  'STORE_STAFF',
  'MANAGER',
  'JEWELER',
  'DELIVERY_STAFF',
  'ADMIN',
] as const;

export type SystemRoleCode = (typeof SYSTEM_ROLE_CODES)[number];

/** Grants of a new V3 database. ADMIN may change them later; the seed never puts one back. */
export const SYSTEM_ROLE_PERMISSIONS = {
  CUSTOMER: ['quote.request', 'order.create', 'source.manage'],
  STORE_STAFF: [
    'fingerprint.capture',
    'store.handover',
    'order.read',
    'claim.intake',
  ],
  MANAGER: [
    'quote.approve',
    'production.qc',
    'order.manage',
    'inventory.manage',
    'production.assign',
    'delivery.manage',
    'claim.manage',
    'catalog.manage',
    'price.manage',
    'knowledge.manage',
    'order.read',
    'claim.intake',
  ],
  JEWELER: ['quote.assess', 'production.execute'],
  DELIVERY_STAFF: ['delivery.execute'],
  ADMIN: [
    'user.manage',
    'role.manage',
    'setting.manage',
    'knowledge.manage',
    'audit.read',
  ],
} as const satisfies Record<SystemRoleCode, readonly PermissionCode[]>;
