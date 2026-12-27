import { LEGACY_PERMISSIONS } from './legacy-permissions';
import {
  PERMISSIONS,
  PERMISSION_DEFINITIONS,
  SYSTEM_ROLE_CODES,
  SYSTEM_ROLE_PERMISSIONS,
  type SystemRoleCode,
} from './permissions';

type LegacyName = keyof typeof LEGACY_PERMISSIONS;

/** Grants before V3 (`RBAC_V1_ROLE_PERMISSIONS` on dev b0df136a). */
const GRANTS_BEFORE_V3: Record<SystemRoleCode, readonly LegacyName[]> = {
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
};

/** Added on purpose by MEMORA_V3_IAM_FINAL.md section 5. */
const WIDENED_BY_V3: Partial<Record<SystemRoleCode, readonly LegacyName[]>> = {
  // delivery.manage and claim.intake belong to the Manager in V3.
  MANAGER: ['DELIVERY_DISPATCH', 'CLAIM_INTAKE', 'CLAIM_CREATE_ON_BEHALF'],
  ADMIN: ['KNOWLEDGE_MANAGE'],
};

function rolesHolding(code: string): SystemRoleCode[] {
  return SYSTEM_ROLE_CODES.filter((role) =>
    (SYSTEM_ROLE_PERMISSIONS[role] as readonly string[]).includes(code),
  );
}

describe('V3 permission catalog', () => {
  it('has 24 unique codes, each granted to at least one role, in 27 grants', () => {
    const codes = PERMISSION_DEFINITIONS.map((definition) => definition.code);

    expect(codes).toHaveLength(24);
    expect(new Set(codes).size).toBe(24);
    expect(codes.filter((code) => rolesHolding(code).length === 0)).toEqual([]);
    expect(Object.values(SYSTEM_ROLE_PERMISSIONS).flat()).toHaveLength(27);
  });

  it('gives audit.read, user.manage and role.manage to ADMIN only', () => {
    for (const code of [
      PERMISSIONS.AUDIT_READ,
      PERMISSIONS.USER_MANAGE,
      PERMISSIONS.ROLE_MANAGE,
    ]) {
      expect(rolesHolding(code)).toEqual(['ADMIN']);
    }
  });

  it('PERMISSIONS holds V3 codes only', () => {
    const codes = PERMISSION_DEFINITIONS.map((definition) => definition.code);

    expect(
      Object.values(PERMISSIONS).filter((code) => !codes.includes(code)),
    ).toEqual([]);
  });
});

describe('temporary map of the old permission names', () => {
  it('covers the 55 old names', () => {
    expect(Object.keys(LEGACY_PERMISSIONS)).toHaveLength(55);
  });

  it('opens no route to a role that did not have it, except what V3 adds', () => {
    const opened = Object.fromEntries(
      SYSTEM_ROLE_CODES.map((role) => [
        role,
        (Object.keys(LEGACY_PERMISSIONS) as LegacyName[])
          .filter(
            (name) =>
              rolesHolding(LEGACY_PERMISSIONS[name]).includes(role) &&
              !GRANTS_BEFORE_V3[role].includes(name),
          )
          .sort(),
      ]),
    );

    expect(opened).toEqual(
      Object.fromEntries(
        SYSTEM_ROLE_CODES.map((role) => [
          role,
          [...(WIDENED_BY_V3[role] ?? [])].sort(),
        ]),
      ),
    );
  });

  it('maps every customer-only name to a code only CUSTOMER holds', () => {
    const customerOnly = (
      Object.keys(LEGACY_PERMISSIONS) as LegacyName[]
    ).filter(
      (name) =>
        name.endsWith('_OWN') || GRANTS_BEFORE_V3.CUSTOMER.includes(name),
    );

    expect(customerOnly).toHaveLength(15);
    for (const name of customerOnly) {
      expect(rolesHolding(LEGACY_PERMISSIONS[name])).toEqual(['CUSTOMER']);
    }
  });
});
