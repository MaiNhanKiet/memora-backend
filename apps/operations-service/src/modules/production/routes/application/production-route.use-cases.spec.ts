import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ProductionRouteUseCases } from './production-route.use-cases';
import { validateRouteSteps } from './production-route.validation';
import { resolveProductionSteps } from '../../work-orders/infrastructure/work-order-snapshots';
import type {
  NewRouteVersion,
  ProductionRouteCatalog,
  ProductionRouteRepository,
  RouteLaserProfileRow,
} from './production-route.repository';

const TEMPLATE = '44444444-4444-4444-8444-444444444444';
const VARIANT = '55555555-5555-4555-8555-555555555555';
const MATERIAL = '11111111-1111-4111-8111-111111111111';
const PROFILE = '33333333-3333-4333-8333-333333333333';
const USER = '22222222-2222-4222-8222-222222222222';

const binding = (overrides: Record<string, unknown> = {}) => ({
  templateVariantId: VARIANT,
  materialId: MATERIAL,
  personalizationType: 'FINGERPRINT',
  machineCode: 'LASER-01',
  laserProcessProfileId: PROFILE,
  depthMeasurementRequired: true,
  maximumSafeDepthMm: 0.2,
  ...overrides,
});

const step = (code: string, sequenceNo: number, extra = {}) => ({
  code,
  name: code,
  sequenceNo,
  requiredSkills: [],
  laserProfiles: [],
  ...extra,
});

const laserStep = (laserProfiles = [binding()], skill = 'LASER_ENGRAVING') =>
  step('LASER_ENGRAVE', 2, {
    requiredSkills: [{ skillCode: skill, minLevel: 2 }],
    laserProfiles,
  });

const steps = (middle: object[] = [laserStep()]) =>
  [step('PREPARE', 1), ...middle, step('FINISHING', 9)] as never;

const profileRow = (
  o: Partial<RouteLaserProfileRow> = {},
): RouteLaserProfileRow => ({
  id: PROFILE,
  materialId: MATERIAL,
  machineCode: 'LASER-01',
  personalizationType: 'FINGERPRINT',
  expectedDepthMm: 0.1,
  status: 'ACTIVE',
  approvedAt: new Date('2026-01-01'),
  effectiveFrom: new Date('2026-01-01'),
  effectiveTo: null,
  ...o,
});

function setup(
  profile: RouteLaserProfileRow | null = profileRow(),
  variants = [{ id: VARIANT, materialId: MATERIAL }],
) {
  const saved: NewRouteVersion[] = [];
  const createVersion = jest.fn((input: NewRouteVersion) => {
    input.verifyProfiles(profile ? [profile] : [], new Date());
    saved.push(input);
    return Promise.resolve({
      routeId: 'r2',
      versionNo: 2,
      deactivatedRouteIds: ['r1'],
    } as never);
  });
  const repository: ProductionRouteRepository = { createVersion };
  const assertTemplateExists = jest.fn().mockResolvedValue(undefined);
  const listVariants = jest.fn().mockResolvedValue(variants);
  const catalog: ProductionRouteCatalog = {
    assertTemplateExists,
    listVariants,
  };
  return {
    useCases: new ProductionRouteUseCases(repository, catalog),
    createVersion,
    listVariants,
    saved,
  };
}

const request = (stepList: never = steps()) => ({
  actor: { userId: USER },
  ringTemplateId: TEMPLATE,
  routeCode: 'STANDARD',
  name: 'Standard route',
  steps: stepList,
});

describe('route step validation', () => {
  it.each([
    ['PREPARE not first', [step('CASTING', 1), step('FINISHING', 2)]],
    [
      'FINISHING not last',
      [step('PREPARE', 1), step('FINISHING', 2), step('POLISH', 3)],
    ],
    [
      'duplicate code',
      [
        step('PREPARE', 1),
        step('POLISH', 2),
        step('POLISH', 3),
        step('FINISHING', 4),
      ],
    ],
    [
      'duplicate sequence',
      [step('PREPARE', 1), step('POLISH', 1), step('FINISHING', 2)],
    ],
    [
      'laser code outside LASER_ENGRAVE',
      [step('PREPARE', 1), step('LASER_CLEAN', 2), step('FINISHING', 3)],
    ],
    [
      'laser step without binding',
      [step('PREPARE', 1), laserStep([]), step('FINISHING', 3)],
    ],
    [
      'laser step without skill',
      [
        step('PREPARE', 1),
        laserStep([binding()], 'POLISHING'),
        step('FINISHING', 3),
      ],
    ],
    [
      'bindings on a plain step',
      [
        step('PREPARE', 1, { laserProfiles: [binding()] }),
        step('FINISHING', 3),
      ],
    ],
    [
      'skill level out of range',
      [
        step('PREPARE', 1, {
          requiredSkills: [{ skillCode: 'X', minLevel: 4 }],
        }),
        step('FINISHING', 3),
      ],
    ],
  ])('rejects %s', (_name, list) => {
    expect(() => validateRouteSteps(list as never)).toThrow(
      BadRequestException,
    );
  });

  it('sorts, fills requiredPermission and stays readable by resolveProductionSteps', () => {
    const result = validateRouteSteps([
      step('FINISHING', 9),
      laserStep(),
      step('PREPARE', 1),
    ] as never);
    expect(result.map((s) => s.code)).toEqual([
      'PREPARE',
      'LASER_ENGRAVE',
      'FINISHING',
    ]);
    expect(result[1].requiredPermission).toBe('LASER_OPERATE');
    expect(result[0].requiredPermission).toBe('PRODUCTION_STEP_EXECUTE');
    const json = result.map(({ laserProfiles, ...rest }) => ({
      ...rest,
      ...(rest.code === 'LASER_ENGRAVE' && { laserProfiles }),
    }));
    const planned = resolveProductionSteps(
      json,
      {
        templateVariantId: VARIANT,
        materialId: MATERIAL,
        personalizationPackage: 'FINGERPRINT',
        standardSize: 10,
        targetSize: 10,
      } as never,
      true,
    );
    expect(planned.map((s) => s.code)).toEqual([
      'PREPARE',
      'LASER_ENGRAVE',
      'FINISHING',
    ]);
  });
});

describe('ProductionRouteUseCases.createVersion', () => {
  it('creates the version and reports the deactivated ones', async () => {
    const { useCases, saved } = setup();
    const result = await useCases.createVersion(request(), USER);
    expect(result.deactivatedRouteIds).toEqual(['r1']);
    expect(saved[0]).toMatchObject({
      ringTemplateId: TEMPLATE,
      actorUserId: USER,
      profileIds: [PROFILE],
    });
  });

  it('skips Commerce variants and profiles when there is no laser step', async () => {
    const { useCases, listVariants, saved } = setup();
    await useCases.createVersion(request(steps([step('POLISH', 2)])), USER);
    expect(listVariants).not.toHaveBeenCalled();
    expect(saved[0].profileIds).toEqual([]);
  });

  it('rejects a variant that is not in the template', async () => {
    const { useCases, createVersion } = setup(profileRow(), []);
    await expect(useCases.createVersion(request(), USER)).rejects.toThrow(
      'PRODUCTION_ROUTE_INVALID',
    );
    expect(createVersion).not.toHaveBeenCalled();
  });

  it('rejects a binding material that differs from the variant', async () => {
    const { useCases } = setup(profileRow(), [
      { id: VARIANT, materialId: '66666666-6666-4666-8666-666666666666' },
    ]);
    await expect(useCases.createVersion(request(), USER)).rejects.toThrow(
      'PRODUCTION_ROUTE_INVALID',
    );
  });

  it('rejects an inactive profile with 409', async () => {
    const { useCases } = setup(profileRow({ status: 'DRAFT' }));
    await expect(useCases.createVersion(request(), USER)).rejects.toThrow(
      new ConflictException('LASER_PROFILE_NOT_ACTIVE'),
    );
  });

  it('rejects an unknown profile with 404', async () => {
    const { useCases } = setup(null);
    await expect(
      useCases.createVersion(request(), USER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a profile whose machine differs', async () => {
    const { useCases } = setup(profileRow({ machineCode: 'LASER-02' }));
    await expect(useCases.createVersion(request(), USER)).rejects.toThrow(
      'PRODUCTION_ROUTE_INVALID',
    );
  });

  it('rejects a profile deeper than the binding limit', async () => {
    const { useCases } = setup(profileRow({ expectedDepthMm: 0.3 }));
    await expect(useCases.createVersion(request(), USER)).rejects.toThrow(
      'PRODUCTION_ROUTE_INVALID',
    );
  });
});
