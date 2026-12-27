import type { PrismaClient } from '../generated/prisma/client';
import { seedIamCatalog } from './iam-catalog.seed';

type Row = { id: string; code: string };

/** Enough of Prisma to run the seed twice against the same rows. */
function fakeDatabase() {
  const roles: Row[] = [];
  const permissions: Row[] = [];
  const grants = new Set<string>();
  const upsertInto =
    (rows: Row[]) =>
    ({ where, create }: { where: { code: string }; create: Row }) => {
      let row = rows.find((known) => known.code === where.code);
      if (row === undefined) {
        row = { id: create.id, code: create.code };
        rows.push(row);
      }
      return Promise.resolve(row);
    };
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    role: { upsert: upsertInto(roles) },
    permission: {
      upsert: upsertInto(permissions),
      findMany: () => Promise.resolve([...permissions]),
    },
    rolePermission: {
      createMany: ({
        data,
      }: {
        data: { roleId: string; permissionId: string }[];
      }) => {
        const before = grants.size;
        data.forEach((grant) =>
          grants.add(`${grant.roleId}:${grant.permissionId}`),
        );
        return Promise.resolve({ count: grants.size - before });
      },
    },
  };
  const prisma = {
    $transaction: (run: (client: typeof tx) => unknown) => run(tx),
  } as unknown as PrismaClient;
  return { prisma, permissions, grants };
}

describe('seedIamCatalog', () => {
  it('writes 6 roles, 24 permissions and 27 grants once', async () => {
    const db = fakeDatabase();

    const first = await seedIamCatalog(db.prisma);
    const second = await seedIamCatalog(db.prisma);

    expect(first).toMatchObject({ roles: 6, grantsCreated: 27 });
    expect(first.permissionsCreated).toHaveLength(24);
    expect(second).toEqual({
      roles: 6,
      permissionsCreated: [],
      permissionsUpdated: 24,
      grantsCreated: 0,
    });
  });

  it('never brings back a grant an Admin removed', async () => {
    const db = fakeDatabase();
    await seedIamCatalog(db.prisma);
    const [removed] = db.grants;
    db.grants.delete(removed);

    await seedIamCatalog(db.prisma);

    expect(db.grants.has(removed)).toBe(false);
  });

  it('grants a permission that a later release adds', async () => {
    const db = fakeDatabase();
    await seedIamCatalog(db.prisma);
    const index = db.permissions.findIndex((row) => row.code === 'audit.read');
    const [{ id }] = db.permissions.splice(index, 1);
    [...db.grants]
      .filter((grant) => grant.endsWith(id))
      .forEach((grant) => db.grants.delete(grant));

    const result = await seedIamCatalog(db.prisma);

    expect(result.permissionsCreated).toEqual(['audit.read']);
    expect(result.grantsCreated).toBe(1);
  });
});
