import type { PermissionCode } from './permissions';

/**
 * TEMPORARY (docs/plans/active/iam-v3-auth.md section 5): the 55 permission names used before
 * V3, each mapped to the V3 code that replaces it (docs/V3_API_AUDIT.md section 5.2). Routes
 * of Commerce, Operations and Experience still use these names; each domain drops its own
 * names in its V3 step, and this file goes with the last one. Do not add a name.
 */
export const LEGACY_PERMISSIONS = {
  // IAM
  IAM_USER_READ: 'user.manage',
  IAM_USER_PROVISION: 'user.manage',
  IAM_USER_STATUS_MANAGE: 'user.manage',
  IAM_USER_ROLE_ASSIGN: 'role.manage',
  IAM_RBAC_MANAGE: 'role.manage',
  IAM_SECURITY_AUDIT_READ: 'audit.read',

  // Catalog, pricing and inventory
  CATALOG_TEMPLATE_MANAGE: 'catalog.manage',
  CATALOG_VARIANT_MANAGE: 'catalog.manage',
  CATALOG_OPTION_MANAGE: 'catalog.manage',
  PRICING_MANAGE: 'price.manage',
  INVENTORY_ALLOCATE: 'inventory.manage',
  INVENTORY_MANAGE: 'inventory.manage',

  // Customer-only: every code below is granted to CUSTOMER and to no other role
  CART_MANAGE_OWN: 'order.create',
  ORDER_CREATE: 'order.create',
  ORDER_READ_OWN: 'order.create',
  ORDER_FINAL_CONFIRM: 'order.create',
  ORDER_CANCEL_REQUEST_OWN: 'order.create',
  FULFILLMENT_PREFERENCE_UPDATE_OWN: 'order.create',
  CLAIM_SUBMIT_OWN: 'order.create',
  DATA_RIGHTS_REQUEST_OWN: 'order.create',
  MEMORY_MANAGE_OWN: 'order.create',
  MEMORY_SHARE_OWN: 'order.create',
  MEMORY_REVOKE_SHARE_OWN: 'order.create',
  DESIGN_SUBMIT_OWN: 'source.manage',
  DESIGN_CHANGE_REQUEST_OWN: 'source.manage',
  SOURCE_AUDIO_UPLOAD_OWN: 'source.manage',
  CONSENT_MANAGE_OWN: 'source.manage',

  // Orders and design review
  ORDER_READ_OPERATIONS: 'order.read',
  ORDER_MANAGE_OPERATIONS: 'order.manage',
  DESIGN_REVIEW: 'quote.approve',
  DESIGN_CHANGE_APPROVE: 'quote.approve',
  SOURCE_CAPTURE: 'fingerprint.capture',

  // Production
  PRODUCTION_PLAN: 'production.assign',
  PRODUCTION_ASSIGN: 'production.assign',
  PRODUCTION_EXCEPTION_APPROVE: 'production.assign',
  PRODUCTION_STEP_EXECUTE: 'production.execute',
  LASER_OPERATE: 'production.execute',
  FINAL_QC: 'production.qc',
  PRODUCTION_DISPOSITION: 'production.qc',

  // Delivery and pickup
  DELIVERY_ASSIGN: 'delivery.manage',
  DELIVERY_REASSIGN: 'delivery.manage',
  DELIVERY_DISPATCH: 'delivery.manage',
  DELIVERY_ACCEPT: 'delivery.execute',
  DELIVERY_UPDATE: 'delivery.execute',
  RECIPIENT_VERIFY: 'delivery.execute',
  HANDOVER_RECORD: 'delivery.execute',
  PICKUP_HANDOVER: 'store.handover',

  // After-sales
  CLAIM_DECIDE: 'claim.manage',
  CLAIM_SERVICE_QUOTE_MANAGE: 'claim.manage',
  CLAIM_INTAKE: 'claim.intake',
  CLAIM_CREATE_ON_BEHALF: 'claim.intake',

  // Platform. The V3 documents leave DATA_RIGHTS_PROCESS and MEMORY_TEMPLATE_MANAGE open;
  // both stay with ADMIN.
  DATA_RIGHTS_PROCESS: 'user.manage',
  KNOWLEDGE_MANAGE: 'knowledge.manage',
  SYSTEM_SETTINGS_MANAGE: 'setting.manage',
  MEMORY_TEMPLATE_MANAGE: 'setting.manage',
} as const satisfies Record<string, PermissionCode>;
