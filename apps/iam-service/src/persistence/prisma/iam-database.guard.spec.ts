import { assertIamV3Database } from './iam-database.guard';

function check(probe: Record<string, unknown>) {
  const row = {
    database: 'some_db',
    schema: 'iam',
    isV3: true,
    isLegacy: false,
    ...probe,
  };
  return assertIamV3Database(
    { $queryRaw: () => Promise.resolve([row]) } as never,
    'iam',
  );
}

describe('assertIamV3Database', () => {
  it('returns the database name of a V3 database', async () => {
    await expect(check({})).resolves.toBe('some_db');
  });

  it.each([
    ['the old MEMORA database', { isLegacy: true }, 'old MEMORA database'],
    ['a database without the V3 tables', { isV3: false }, 'no IAM V3 tables'],
    ['another schema', { schema: 'public' }, 'schema "iam"'],
  ])('refuses %s', async (_case, probe, message) => {
    await expect(check(probe)).rejects.toThrow(message);
  });
});
