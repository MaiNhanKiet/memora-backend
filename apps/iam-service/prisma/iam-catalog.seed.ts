import {
  PERMISSION_DEFINITIONS,
  SYSTEM_ROLE_PERMISSIONS,
  type PermissionCode,
  type SystemRoleCode,
} from '../../../libs/contracts/src/iam/permissions';
import type { PrismaClient } from '../generated/prisma/client';

/** Ids are the ones of MEMORA_V3_SEED_DEMO.sql, so every environment shares them. */
export const SYSTEM_ROLE_DEFINITIONS: readonly {
  readonly id: string;
  readonly code: SystemRoleCode;
  readonly name: string;
  readonly description: string;
}[] = [
  {
    id: '14f993b5-901c-50b4-b722-595c90909541',
    code: 'ADMIN',
    name: 'Administrator',
    description: 'Quản lý user, phân quyền và cấu hình hệ thống',
  },
  {
    id: '2145bbc2-9547-54bc-8335-f389be571bba',
    code: 'CUSTOMER',
    name: 'Customer',
    description: 'Khách hàng; tự gán khi tạo tài khoản',
  },
  {
    id: '57a30535-0d63-5632-82d3-e27a923cb240',
    code: 'MANAGER',
    name: 'Manager',
    description: 'Duyệt, điều phối và quản lý vận hành',
  },
  {
    id: '6797bd73-7f44-551a-9fff-65ff0464be9d',
    code: 'JEWELER',
    name: 'Jeweler',
    description: 'Thợ kim hoàn: kiểm tra khả thi và sản xuất',
  },
  {
    id: '6803ae11-9b45-5320-bc65-4db61ea8651d',
    code: 'STORE_STAFF',
    name: 'Store Staff',
    description: 'Nhân viên cửa hàng: thu vân tay và bàn giao nhẫn',
  },
  {
    id: '11cf977c-1049-5905-b4f0-713bef6e8904',
    code: 'DELIVERY_STAFF',
    name: 'Shipper',
    description: 'Nhân viên giao hàng',
  },
];

export const PERMISSION_IDS: Readonly<Record<PermissionCode, string>> = {
  'quote.request': 'bb204918-73fe-5170-9222-49fdee1bc026',
  'order.create': '855ad9ec-6ec0-5544-bcc4-a2a1b28ecb32',
  'source.manage': 'f05edd74-f4c2-5767-8873-ed3690946ebe',
  'quote.assess': 'ec3111bd-b4c7-5bcd-a1ad-bce0c0faad76',
  'production.execute': 'aadab125-0c84-543a-8f67-37df22a7adee',
  'quote.approve': 'cf9ddd01-5de5-563f-8aed-de9c4d2fd6d6',
  'production.qc': '707d913b-3b8c-5376-bfee-7150462b6b31',
  'order.manage': 'ad9ca711-a014-5bb9-abce-e9890e12ef7e',
  'fingerprint.capture': '6a128693-3e56-5e94-8f9e-f00a82a4f42d',
  'delivery.execute': '53698060-c97a-5f5b-bd37-9a5fc530fbdb',
  'user.manage': '7f290eb9-470c-52c7-8ff1-355acdc933b0',
  'role.manage': '63232449-d14a-5e13-8c21-7ab84ce5850d',
  'inventory.manage': '0f7358f7-e098-5c00-b5b2-68ea977f5ed3',
  'production.assign': '9d931526-d07d-558c-9c1a-de14ecc64f7a',
  'delivery.manage': 'e6bc537c-6e9a-5c2a-9142-8893e654daa8',
  'store.handover': '12b21693-9f11-51e0-84da-3078ab82ac1e',
  'claim.manage': 'd88d7f1f-3375-5b36-a418-7d0f15661534',
  'catalog.manage': '98aa4f64-6c2b-5d26-bfb8-ea6db54d3561',
  'price.manage': '53a7b864-d54e-5ab1-bb69-f00af6237cbe',
  'setting.manage': '0d69d01b-ef3e-595a-85e9-864d8f27aa11',
  'knowledge.manage': 'f37997bd-8e5c-5cfe-b291-21fcad7d2a02',
  'order.read': '0fc68322-21bb-5a8d-996c-0894125aea41',
  'claim.intake': '8189eb83-a7af-5537-8ad6-d82cd6adc093',
  // Added by docs/plans/active/iam-v3-auth.md; not in the demo seed.
  'audit.read': '3f1c7a52-9d64-4b0e-8a27-5c6e1f0b9d38',
};

export type IamCatalogSeedResult = {
  readonly roles: number;
  readonly permissionsCreated: readonly PermissionCode[];
  readonly permissionsUpdated: number;
  readonly grantsCreated: number;
};

/**
 * Idempotent. Roles and permissions are upserted by code. The default grants of a permission
 * are written only in the run that creates it, so a grant an Admin removed never comes back.
 */
export async function seedIamCatalog(
  prisma: PrismaClient,
): Promise<IamCatalogSeedResult> {
  return prisma.$transaction(async (tx) => {
    // Two seeds at once would both see a permission as missing.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('memora.iam.seed'))`;

    const roleIds = new Map<SystemRoleCode, string>();
    for (const { id, code, name, description } of SYSTEM_ROLE_DEFINITIONS) {
      const role = await tx.role.upsert({
        where: { code },
        create: { id, code, name, description },
        update: { name, description },
      });
      roleIds.set(code, role.id);
    }

    const existing = new Set(
      (await tx.permission.findMany({ select: { code: true } })).map(
        (permission) => permission.code,
      ),
    );
    const created = new Map<PermissionCode, string>();
    for (const { code, description } of PERMISSION_DEFINITIONS) {
      const permission = await tx.permission.upsert({
        where: { code },
        create: { id: PERMISSION_IDS[code], code, description },
        update: { description },
      });
      if (!existing.has(code)) {
        created.set(code, permission.id);
      }
    }

    const grants = [...roleIds].flatMap(([roleCode, roleId]) =>
      SYSTEM_ROLE_PERMISSIONS[roleCode].flatMap((code: PermissionCode) => {
        const permissionId = created.get(code);
        return permissionId === undefined ? [] : [{ roleId, permissionId }];
      }),
    );
    const { count } = await tx.rolePermission.createMany({
      data: grants,
      skipDuplicates: true,
    });

    return {
      roles: roleIds.size,
      permissionsCreated: [...created.keys()],
      permissionsUpdated: PERMISSION_DEFINITIONS.length - created.size,
      grantsCreated: count,
    };
  });
}
