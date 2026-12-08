import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AuthenticatedPrincipal } from '@app/auth';
import type { ProductionSetupGrpcClient } from '../../clients/production-setup-grpc.client';
import {
  CreateLaserProfileDto,
  CreateProductionRouteDto,
  JewelerSkillsQueryDto,
  LaserProfilesQueryDto,
  UpsertJewelerSkillDto,
} from '../dto/production-setup.dto';
import { toProductionPackageResponse } from '../mappers/production-package.mapper';
import { JewelerSkillsController } from './jeweler-skills.controller';
import { LaserProfilesController } from './laser-profiles.controller';
import { ProductionPackagesController } from './production-packages.controller';
import { ProductionRoutesController } from './production-routes.controller';

const USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  roles: ['MANAGER'],
  permissions: ['PRODUCTION_PLAN', 'PRODUCTION_ASSIGN'],
} as unknown as AuthenticatedPrincipal;
const UUID = '22222222-2222-4222-8222-222222222222';

function mockClient() {
  return {
    getProductionPackage: jest.fn(),
    listLaserProfiles: jest.fn(),
    createLaserProfile: jest.fn(),
    approveLaserProfile: jest.fn(),
    createProductionRouteVersion: jest.fn(),
    getProductionDashboard: jest.fn(),
    listJewelerSkills: jest.fn(),
    upsertJewelerSkill: jest.fn(),
  };
}

async function errorsOf<T extends object>(cls: new () => T, plain: object) {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((e) => e.property);
}

const validProfile = {
  code: 'FP_GOLD',
  materialId: UUID,
  machineCode: 'LASER-01',
  personalizationType: 'FINGERPRINT',
  expectedDepthMm: 0.15,
};

describe('production setup controllers', () => {
  it('forwards the verified actor and list defaults for laser profiles', async () => {
    const client = mockClient();
    client.listLaserProfiles.mockResolvedValue({
      page: 1,
      limit: 20,
      total: 0,
    });
    const controller = new LaserProfilesController(
      client as unknown as ProductionSetupGrpcClient,
    );
    const query = plainToInstance(LaserProfilesQueryDto, {
      materialId: UUID.toUpperCase(),
    });
    const res = await controller.list(USER, query);
    const call = (client.listLaserProfiles.mock.calls as unknown[][])[0][0] as {
      actor: { userId: string };
      page: number;
      limit: number;
      materialId: string;
    };
    expect(call.actor.userId).toBe(USER.userId);
    expect(call.page).toBe(1);
    expect(call.limit).toBe(20);
    expect(call.materialId).toBe(UUID);
    expect(res).toBeDefined();
  });

  it('does not forward a client-supplied actor on approve', async () => {
    const client = mockClient();
    client.approveLaserProfile.mockResolvedValue({});
    const controller = new LaserProfilesController(
      client as unknown as ProductionSetupGrpcClient,
    );
    await controller.approve(USER, UUID, {});
    expect(client.approveLaserProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        profileId: UUID,
        expectedUpdatedAt: undefined,
        actor: expect.objectContaining({
          userId: USER.userId,
        }) as unknown,
      }),
    );
  });

  it('defaults requiredSkills and laserProfiles to [] for routes', async () => {
    const client = mockClient();
    client.createProductionRouteVersion.mockResolvedValue({});
    const controller = new ProductionRoutesController(
      client as unknown as ProductionSetupGrpcClient,
    );
    const body = plainToInstance(CreateProductionRouteDto, {
      ringTemplateId: UUID,
      routeCode: 'STANDARD',
      name: 'Standard',
      steps: [{ code: 'PREPARE', name: 'Prepare', sequenceNo: 1 }],
    });
    await controller.create(USER, body);
    const call = (
      client.createProductionRouteVersion.mock.calls as unknown[][]
    )[0][0] as {
      steps: { requiredSkills: unknown[]; laserProfiles: unknown[] }[];
    };
    expect(call.steps[0].requiredSkills).toEqual([]);
    expect(call.steps[0].laserProfiles).toEqual([]);
  });

  it('parses package snapshots and drops the Json fields', async () => {
    const client = mockClient();
    client.getProductionPackage.mockResolvedValue({
      packageId: UUID,
      laserProcessSnapshotJson: '{"depth":0.1}',
      placementSnapshotJson: 'not json',
      workOrders: undefined,
    });
    const controller = new ProductionPackagesController(
      client as unknown as ProductionSetupGrpcClient,
    );
    const res = await controller.get(USER, UUID);
    expect(res.laserProcessSnapshot).toEqual({ depth: 0.1 });
    expect(res.placementSnapshot).toBeNull();
    expect(res.workOrders).toEqual([]);
    expect('laserProcessSnapshotJson' in res).toBe(false);
    expect('placementSnapshotJson' in res).toBe(false);
  });

  it('returns null snapshots when absent or not an object', () => {
    const res = toProductionPackageResponse({
      laserProcessSnapshotJson: '[1]',
      workOrders: [],
    } as never);
    expect(res.laserProcessSnapshot).toBeNull();
    expect(res.placementSnapshot).toBeNull();
  });

  it('lowercases the jeweler id on upsert', async () => {
    const client = mockClient();
    client.upsertJewelerSkill.mockResolvedValue({});
    const controller = new JewelerSkillsController(
      client as unknown as ProductionSetupGrpcClient,
    );
    await controller.upsert(USER, UUID.toUpperCase(), {
      skillCode: 'LASER_ENGRAVING',
      level: 2,
    });
    expect(client.upsertJewelerSkill).toHaveBeenCalledWith(
      expect.objectContaining({ jewelerId: UUID, level: 2 }),
    );
  });
});

describe('production setup DTO validation', () => {
  it('accepts a valid laser profile', async () => {
    expect(await errorsOf(CreateLaserProfileDto, validProfile)).toEqual([]);
  });

  it.each([
    [{ code: 'lower' }, 'code'],
    [{ machineCode: 'bad code!' }, 'machineCode'],
    [{ personalizationType: 'OTHER' }, 'personalizationType'],
    [{ powerPct: 101 }, 'powerPct'],
    [{ passes: 0 }, 'passes'],
    [{ expectedDepthMm: 0 }, 'expectedDepthMm'],
  ])('rejects bad laser profile %j', async (patch, field) => {
    expect(
      await errorsOf(CreateLaserProfileDto, { ...validProfile, ...patch }),
    ).toContain(field);
  });

  it('rejects empty steps and out-of-range skill level', async () => {
    expect(
      await errorsOf(CreateProductionRouteDto, {
        ringTemplateId: UUID,
        routeCode: 'R',
        name: 'n',
        steps: [],
      }),
    ).toContain('steps');
    const nested = await validate(
      plainToInstance(CreateProductionRouteDto, {
        ringTemplateId: UUID,
        routeCode: 'R',
        name: 'n',
        steps: [
          {
            code: 'PREPARE',
            name: 'p',
            sequenceNo: 1,
            requiredSkills: [{ skillCode: 'X', minLevel: 4 }],
          },
        ],
      }),
    );
    expect(nested).toHaveLength(1);
  });

  it('transforms boolean queries and rejects limit > 100', async () => {
    const ok = plainToInstance(JewelerSkillsQueryDto, {
      active: 'true',
      effectiveOnly: 'false',
    });
    expect(ok.active).toBe(true);
    expect(ok.effectiveOnly).toBe(false);
    expect(await validate(ok)).toHaveLength(0);
    expect(
      await errorsOf(JewelerSkillsQueryDto, { limit: '101', active: 'maybe' }),
    ).toEqual(expect.arrayContaining(['limit', 'active']));
  });

  it('rejects skill level 4 and non-ISO expiresAt', async () => {
    expect(
      await errorsOf(UpsertJewelerSkillDto, {
        skillCode: 'A',
        level: 4,
        expiresAt: 'tomorrow',
      }),
    ).toEqual(expect.arrayContaining(['level', 'expiresAt']));
  });
});
