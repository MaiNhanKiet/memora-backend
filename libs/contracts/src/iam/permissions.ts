import { createHash } from 'node:crypto';

/**
 * MEMORA RBAC v1 permission registry.
 * Canonical runtime catalog. Approval spec: `rbac-v1.approved.json`.
 * Codes are user-approved v1 technical names (2026-10-15), not historical MF tracker names
 * except DESIGN_REVIEW, FINAL_QC, and LASER_OPERATE which also appear in the DB Tracker.
 * v1.1 (user-approved 2026-11-13, decision D-P-01 in docs/plans/archive/operations-personalization.md):
 * CONSENT_MANAGE_OWN and DESIGN_CHANGE_REQUEST_OWN for CUSTOMER. Existing databases receive
 * them through IAM migration 20261113090000_iam_rbac_v1_1_personalization.
 * v1.2 (user-approved 2026-11-25, D-AI-04 in docs/plans/archive/experience-lightrag-consultation.md):
 * KNOWLEDGE_MANAGE for MANAGER. Existing databases receive it through IAM migration
 * 20261125090000_iam_rbac_v1_2_knowledge.
 * v1.3 (user-approved 2026-12-03, replaces role-name checks on Gateway routes):
 * PICKUP_HANDOVER for STORE_STAFF, INVENTORY_MANAGE and PRICING_MANAGE for MANAGER,
 * ORDER_MANAGE_OPERATIONS for STORE_STAFF and MANAGER. Existing databases receive them through
 * IAM migration 20261203090000_iam_rbac_v1_3_operations_admin.
 * v1.4: STORE_STAFF also holds CLAIM_SERVICE_QUOTE_MANAGE (IAM migration
 * 20261205150000_iam_rbac_claim_service_quote_staff).
 * v1.5 (Leader-approved 2026-12-09, B3/B8 in docs/plans/active/business-decisions-1209.md):
 * SYSTEM_SETTINGS_MANAGE for ADMIN only. Existing databases receive it through IAM migration
 * 20261209150000_iam_rbac_v1_5_system_settings.
 * v1.6 (user-approved 2026-12-09, T7 in docs/plans/active/memory-templates.md):
 * MEMORY_TEMPLATE_MANAGE for ADMIN only. Existing databases receive it through IAM migration
 * 20261210130000_iam_rbac_v1_6_memory_templates.
 * The bootstrap marker key stays RBAC v1; its checksum now covers the v1.1 to v1.6 grants.
 */
export const RBAC_V1_MARKER_KEY = 'MEMORA_RBAC_V1_2026_10_15';
export const RBAC_V1_APPROVAL_DATE = '2026-10-15';
export const RBAC_V1_APPROVAL_STATUS = 'APPROVED';
export const RBAC_V1_SCHEMA_VERSION = '1.6.0';
export const RBAC_V1_EXPECTED = {
  roles: 6,
  permissions: 55,
  rolePermissionMappings: 60,
} as const;

export const PERMISSION_DEFINITIONS = [
  {
    code: 'IAM_USER_READ',
    name: 'Read user accounts',
    description: 'Read administrative user identity and account status.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved RBAC v1',
  },
  {
    code: 'IAM_USER_PROVISION',
    name: 'Provision staff accounts',
    description:
      'Provision staff and administrative accounts; never use public signup.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved RBAC v1',
  },
  {
    code: 'IAM_USER_STATUS_MANAGE',
    name: 'Manage user status',
    description:
      'Lock, disable and activate accounts subject to security checks.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved RBAC v1',
  },
  {
    code: 'IAM_USER_ROLE_ASSIGN',
    name: 'Assign user roles',
    description: 'Assign/revoke staff roles with actor attribution and audit.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved RBAC v1',
  },
  {
    code: 'IAM_RBAC_MANAGE',
    name: 'Manage RBAC mappings',
    description: 'Manage grants using controlled, audited operations.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved RBAC v1',
  },
  {
    code: 'IAM_SECURITY_AUDIT_READ',
    name: 'Read security audit events',
    description: 'Read security audit events for one user.',
    domain: 'IAM',
    businessSource: 'IAM admin extension; user-approved 2026-10-20',
  },
  {
    code: 'CATALOG_TEMPLATE_MANAGE',
    name: 'Manage ring templates',
    description: 'Manage ring template definitions and lifecycle.',
    domain: 'CATALOG_INVENTORY',
    businessSource: 'MF01-07; user-approved RBAC v1',
  },
  {
    code: 'CATALOG_VARIANT_MANAGE',
    name: 'Manage template variants',
    description: 'Maintain approved physical variants and constraints.',
    domain: 'CATALOG_INVENTORY',
    businessSource: 'MF01-08; MF04-19; user-approved RBAC v1',
  },
  {
    code: 'CATALOG_OPTION_MANAGE',
    name: 'Manage catalog options',
    description: 'Maintain material, size, gemstone and compatibility options.',
    domain: 'CATALOG_INVENTORY',
    businessSource: 'MF01-07; user-approved RBAC v1',
  },
  {
    code: 'INVENTORY_ALLOCATE',
    name: 'Allocate inventory',
    description: 'Allocate ring blanks and gemstones to authorized production.',
    domain: 'CATALOG_INVENTORY',
    businessSource: 'MF04-03; user-approved RBAC v1',
  },
  {
    code: 'CART_MANAGE_OWN',
    name: 'Manage own cart',
    description: 'Create, edit and remove drafts in the subject’s own cart.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF01-13 to MF01-20; user-approved RBAC v1',
  },
  {
    code: 'ORDER_CREATE',
    name: 'Create order',
    description: 'Create order from validated cart/checkout.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF01-22; MF02-01; user-approved RBAC v1',
  },
  {
    code: 'ORDER_READ_OWN',
    name: 'Read own orders',
    description: 'Read only orders belonging to verified customer identity.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF02-19 to MF02-20; user-approved RBAC v1',
  },
  {
    code: 'ORDER_READ_OPERATIONS',
    name: 'Read operational orders',
    description: 'Read orders only within role-authorized operational scope.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF02; MF05; user-approved RBAC v1',
  },
  {
    code: 'ORDER_FINAL_CONFIRM',
    name: 'Confirm own final quote',
    description: 'Confirm current ring item versions and final quote.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF03-08; user-approved RBAC v1',
  },
  {
    code: 'ORDER_CANCEL_REQUEST_OWN',
    name: 'Request own order cancellation',
    description:
      'Request cancellation; service enforces stage and cancellation policy.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF03-14; user-approved RBAC v1',
  },
  {
    code: 'DESIGN_SUBMIT_OWN',
    name: 'Submit own design for review',
    description: 'Submit eligible personalized ring item version.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF02-15 to MF02-17; MF03-01; user-approved RBAC v1',
  },
  {
    code: 'DESIGN_REVIEW',
    name: 'Review submitted design',
    description:
      'Manager approve/request changes on exact submitted design version.',
    domain: 'ORDERING_DESIGN',
    businessSource:
      'MF03-02 to MF03-03; code appears in DB Tracker; user-approved RBAC v1',
  },
  // No Gateway route checks DESIGN_CHANGE_APPROVE or DESIGN_CHANGE_REQUEST_OWN since 2026-12-09:
  // PERSO-023..025 were removed for the V1/V2 design revision flow (owner checks + DESIGN_REVIEW).
  // Both stay in the catalog and grants by decision (2026-12-09); no RBAC migration.
  {
    code: 'DESIGN_CHANGE_APPROVE',
    name: 'Approve design change',
    description: 'Approve controlled design changes before production lock.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF03-05 to MF03-06; user-approved RBAC v1',
  },
  {
    code: 'DESIGN_CHANGE_REQUEST_OWN',
    name: 'Request change to own design',
    description:
      'Request a change to own submitted ring item design; service enforces stage and ownership.',
    domain: 'ORDERING_DESIGN',
    businessSource:
      'BM04 WF-02 F-12; PERSO-023; D-P-01; user-approved RBAC v1.1',
  },
  {
    code: 'SOURCE_CAPTURE',
    name: 'Capture fingerprint at store',
    description:
      'Store Staff capture with P1, consent, device and session gates.',
    domain: 'PERSONALIZATION',
    businessSource: 'MF02-07; user-approved RBAC v1',
  },
  {
    code: 'SOURCE_AUDIO_UPLOAD_OWN',
    name: 'Upload own audio',
    description: 'Record/upload source audio for permitted ring item.',
    domain: 'PERSONALIZATION',
    businessSource: 'MF02-09 to MF02-10; user-approved RBAC v1',
  },
  {
    code: 'CONSENT_MANAGE_OWN',
    name: 'Manage own personalization consent',
    description:
      'Accept, read and revoke own source- and ring item-scoped Consent.',
    domain: 'PERSONALIZATION',
    businessSource:
      'BM04 WF-01 F-02/F-13; PERSO-001..003; D-P-01; user-approved RBAC v1.1',
  },
  {
    code: 'PRODUCTION_PLAN',
    name: 'Plan production',
    description: 'Plan production release and work order preparation.',
    domain: 'PRODUCTION',
    businessSource: 'MF04-01 to MF04-03; user-approved RBAC v1',
  },
  {
    code: 'PRODUCTION_ASSIGN',
    name: 'Assign production work',
    description:
      'Assign jeweler subject to skill, permission and work order checks.',
    domain: 'PRODUCTION',
    businessSource: 'MF04-17; user-approved RBAC v1',
  },
  {
    code: 'PRODUCTION_STEP_EXECUTE',
    name: 'Execute assigned production step',
    description: 'Execute only assigned and eligible production steps.',
    domain: 'PRODUCTION',
    businessSource: 'MF04-06; MF04-17; user-approved RBAC v1',
  },
  {
    code: 'LASER_OPERATE',
    name: 'Operate laser',
    description:
      'Operate laser only with active laser skill and eligible assignment/package.',
    domain: 'PRODUCTION',
    businessSource:
      'MF04-08; MF04-17; code appears in DB Tracker; user-approved RBAC v1',
  },
  {
    code: 'FINAL_QC',
    name: 'Record final QC',
    description:
      'Record final QC with manager-only and segregation-of-duty checks.',
    domain: 'PRODUCTION',
    businessSource:
      'MF04-11 to MF04-13; code appears in DB Tracker; user-approved RBAC v1',
  },
  {
    code: 'PRODUCTION_DISPOSITION',
    name: 'Decide production disposition',
    description: 'Authorize REWORK, REMAKE or SCRAP with traceability.',
    domain: 'PRODUCTION',
    businessSource: 'MF04-13; MF04-16; user-approved RBAC v1',
  },
  {
    code: 'PRODUCTION_EXCEPTION_APPROVE',
    name: 'Approve production exception',
    description:
      'Review and approve scoped deviations without mutating DESIGN_LOCK.',
    domain: 'PRODUCTION',
    businessSource: 'MF04-06; user-approved RBAC v1',
  },
  {
    code: 'FULFILLMENT_PREFERENCE_UPDATE_OWN',
    name: 'Update own fulfillment preferences',
    description: 'Request permitted fulfillment/address changes.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-04; MF05-17; user-approved RBAC v1',
  },
  {
    code: 'DELIVERY_ASSIGN',
    name: 'Assign delivery staff',
    description: 'Assign a delivery task to appropriate staff.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-15; user-approved RBAC v1',
  },
  {
    code: 'DELIVERY_REASSIGN',
    name: 'Reassign delivery staff',
    description: 'Reassign task with reason and immutable history.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-15; user-approved RBAC v1',
  },
  {
    code: 'DELIVERY_ACCEPT',
    name: 'Accept delivery task',
    description: 'Accept/decline only task assigned to current delivery staff.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-15; user-approved RBAC v1',
  },
  {
    code: 'DELIVERY_UPDATE',
    name: 'Update delivery task',
    description: 'Update progress/failure for assigned delivery task only.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-15 to MF05-16; user-approved RBAC v1',
  },
  {
    code: 'DELIVERY_DISPATCH',
    name: 'Dispatch delivery package',
    description: 'Record store-to-driver package handoff and checks.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-16; user-approved RBAC v1',
  },
  {
    code: 'RECIPIENT_VERIFY',
    name: 'Verify recipient',
    description: 'Verify QR/recipient identity for authorized handover.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-05; MF05-18; user-approved RBAC v1',
  },
  {
    code: 'HANDOVER_RECORD',
    name: 'Record handover',
    description: 'Record immutable proof of physical handover.',
    domain: 'FULFILLMENT',
    businessSource: 'MF05-06; MF05-16; user-approved RBAC v1',
  },
  {
    code: 'CLAIM_SUBMIT_OWN',
    name: 'Submit own claim',
    description: 'Submit claim for own eligible ring item after handover.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-02; user-approved RBAC v1',
  },
  {
    code: 'CLAIM_CREATE_ON_BEHALF',
    name: 'Create claim on behalf of customer',
    description:
      'Store intake acting on verified customer behalf, with attribution.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-02; user-approved RBAC v1',
  },
  {
    code: 'CLAIM_INTAKE',
    name: 'Intake after-sales item',
    description: 'Create custody intake for claim/ring item.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-07; user-approved RBAC v1',
  },
  {
    code: 'CLAIM_DECIDE',
    name: 'Decide after-sales claim',
    description: 'Decide warranty, return or maintenance path with evidence.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-08; user-approved RBAC v1',
  },
  {
    code: 'CLAIM_SERVICE_QUOTE_MANAGE',
    name: 'Manage service quote',
    description:
      'Manage maintenance service quote subject to commercial/payment gates.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-09; manager mapping user-approved RBAC v1',
  },
  {
    code: 'DATA_RIGHTS_REQUEST_OWN',
    name: 'Request personal data rights',
    description: 'Submit verified data rights request for own data.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-06; user-approved RBAC v1',
  },
  {
    code: 'DATA_RIGHTS_PROCESS',
    name: 'Process data rights request',
    description: 'Verify requester and process approved data rights workflow.',
    domain: 'AFTER_SALES_PRIVACY',
    businessSource: 'MF06-06; user-approved RBAC v1',
  },
  {
    code: 'MEMORY_MANAGE_OWN',
    name: 'Manage own memory',
    description: 'Manage digital memory owned by verified customer identity.',
    domain: 'MEMORY',
    businessSource: 'MF05-09 to MF05-12; user-approved RBAC v1',
  },
  {
    code: 'MEMORY_SHARE_OWN',
    name: 'Share own memory',
    description: 'Invite recipient to owner-controlled memory access.',
    domain: 'MEMORY',
    businessSource: 'MF05-12; MF05-21 to MF05-23; user-approved RBAC v1',
  },
  {
    code: 'MEMORY_REVOKE_SHARE_OWN',
    name: 'Revoke own memory share',
    description: 'Revoke memory access while retaining ownership.',
    domain: 'MEMORY',
    businessSource: 'MF05-12; MF05-22; user-approved RBAC v1',
  },
  {
    code: 'KNOWLEDGE_MANAGE',
    name: 'Manage consultation knowledge',
    description:
      'Upload, review, activate, deactivate and re-index AI consultation knowledge documents.',
    domain: 'PLATFORM',
    businessSource:
      'BM04 F-11; D-AI-04 in docs/plans/archive/experience-lightrag-consultation.md; user-approved RBAC v1.2',
  },
  {
    code: 'PICKUP_HANDOVER',
    name: 'Run store pickup handover',
    description:
      'Open a store pickup session, verify the recipient by QR and record the full-order handover at the counter.',
    domain: 'FULFILLMENT',
    businessSource: 'MF03-S05 to MF03-S08; user-approved RBAC v1.3',
  },
  {
    code: 'INVENTORY_MANAGE',
    name: 'Manage inventory stock',
    description:
      'Receive ring blanks and gemstone batches, register certified gemstones, read and adjust inventory movements.',
    domain: 'CATALOG_INVENTORY',
    businessSource: 'BM04 F-05; inventory admin APIs; user-approved RBAC v1.3',
  },
  {
    code: 'PRICING_MANAGE',
    name: 'Manage pricing',
    description:
      'Create price items and price versions, approve or reject price versions, create and activate pricing rules.',
    domain: 'CATALOG_INVENTORY',
    businessSource:
      'BM04 F-01, F-03; pricing admin APIs; user-approved RBAC v1.3',
  },
  {
    code: 'ORDER_MANAGE_OPERATIONS',
    name: 'Manage orders in operations',
    description:
      'Update order production status, draft and publish final quotes, request refunds and reconcile payments.',
    domain: 'ORDERING_DESIGN',
    businessSource: 'MF02-S02 to MF02-S05; MF04-S07; user-approved RBAC v1.3',
  },
  {
    code: 'SYSTEM_SETTINGS_MANAGE',
    name: 'Manage system settings',
    description:
      'Change operational settings such as the bookable delivery capacity ratio and the redelivery fee; every change is recorded in a history.',
    domain: 'PLATFORM',
    businessSource:
      'B3, B8 Leader decisions 2026-12-09 (business-decisions-1209.md WP3); user-approved RBAC v1.5',
  },
  {
    code: 'MEMORY_TEMPLATE_MANAGE',
    name: 'Manage memory templates',
    description:
      'Create, edit, deactivate and delete Digital Memory templates and upload their preview and background images.',
    domain: 'MEMORY',
    businessSource:
      'T7 in docs/plans/active/memory-templates.md (2026-12-09); user-approved RBAC v1.6',
  },
] as const;

export type PermissionDefinition = (typeof PERMISSION_DEFINITIONS)[number];
export type PermissionCode = PermissionDefinition['code'];
export type PermissionDomain = PermissionDefinition['domain'];

export const PERMISSIONS = Object.fromEntries(
  PERMISSION_DEFINITIONS.map((definition) => [
    definition.code,
    definition.code,
  ]),
) as { readonly [Code in PermissionCode]: Code };

export const RBAC_V1_ROLE_CODES = [
  'CUSTOMER',
  'STORE_STAFF',
  'MANAGER',
  'JEWELER',
  'DELIVERY_STAFF',
  'ADMIN',
] as const;

export type RbacV1RoleCode = (typeof RBAC_V1_ROLE_CODES)[number];

export const RBAC_V1_ROLE_PERMISSIONS = {
  CUSTOMER: [
    'CART_MANAGE_OWN',
    'ORDER_CREATE',
    'ORDER_READ_OWN',
    'ORDER_FINAL_CONFIRM',
    'ORDER_CANCEL_REQUEST_OWN',
    'DESIGN_SUBMIT_OWN',
    'DESIGN_CHANGE_REQUEST_OWN',
    'SOURCE_AUDIO_UPLOAD_OWN',
    'CONSENT_MANAGE_OWN',
    'FULFILLMENT_PREFERENCE_UPDATE_OWN',
    'CLAIM_SUBMIT_OWN',
    'DATA_RIGHTS_REQUEST_OWN',
    'MEMORY_MANAGE_OWN',
    'MEMORY_SHARE_OWN',
    'MEMORY_REVOKE_SHARE_OWN',
  ],
  STORE_STAFF: [
    'ORDER_READ_OPERATIONS',
    'SOURCE_CAPTURE',
    'DELIVERY_DISPATCH',
    'RECIPIENT_VERIFY',
    'HANDOVER_RECORD',
    'CLAIM_CREATE_ON_BEHALF',
    'CLAIM_INTAKE',
    'CLAIM_SERVICE_QUOTE_MANAGE',
    'PICKUP_HANDOVER',
    'ORDER_MANAGE_OPERATIONS',
  ],
  MANAGER: [
    'CATALOG_TEMPLATE_MANAGE',
    'CATALOG_VARIANT_MANAGE',
    'CATALOG_OPTION_MANAGE',
    'INVENTORY_ALLOCATE',
    'ORDER_READ_OPERATIONS',
    'DESIGN_REVIEW',
    'DESIGN_CHANGE_APPROVE',
    'PRODUCTION_PLAN',
    'PRODUCTION_ASSIGN',
    'FINAL_QC',
    'PRODUCTION_DISPOSITION',
    'PRODUCTION_EXCEPTION_APPROVE',
    'DELIVERY_ASSIGN',
    'DELIVERY_REASSIGN',
    'CLAIM_DECIDE',
    'CLAIM_SERVICE_QUOTE_MANAGE',
    'KNOWLEDGE_MANAGE',
    'INVENTORY_MANAGE',
    'PRICING_MANAGE',
    'ORDER_MANAGE_OPERATIONS',
  ],
  JEWELER: ['PRODUCTION_STEP_EXECUTE', 'LASER_OPERATE'],
  DELIVERY_STAFF: [
    'DELIVERY_ACCEPT',
    'DELIVERY_UPDATE',
    'RECIPIENT_VERIFY',
    'HANDOVER_RECORD',
  ],
  ADMIN: [
    'IAM_USER_READ',
    'IAM_USER_PROVISION',
    'IAM_USER_STATUS_MANAGE',
    'IAM_USER_ROLE_ASSIGN',
    'IAM_RBAC_MANAGE',
    'IAM_SECURITY_AUDIT_READ',
    'DATA_RIGHTS_PROCESS',
    'SYSTEM_SETTINGS_MANAGE',
    'MEMORY_TEMPLATE_MANAGE',
  ],
} as const satisfies Record<RbacV1RoleCode, readonly PermissionCode[]>;

export type ApprovedGrantPair = {
  readonly roleCode: RbacV1RoleCode;
  readonly permissionCode: PermissionCode;
};

export function listApprovedGrantPairs(): readonly ApprovedGrantPair[] {
  const pairs: ApprovedGrantPair[] = [];
  for (const roleCode of [...RBAC_V1_ROLE_CODES].sort()) {
    const codes = RBAC_V1_ROLE_PERMISSIONS[roleCode];
    for (const permissionCode of [...codes].sort()) {
      pairs.push({ roleCode, permissionCode });
    }
  }
  return pairs;
}

export function rbacV1GrantsChecksum(): string {
  const payload = listApprovedGrantPairs()
    .map((pair) => `${pair.roleCode}\t${pair.permissionCode}`)
    .join('\n');
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}
