import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type {
  AuthorizeLaserExecutionRequest,
  RecordLaserExecutionRequest,
} from '@app/contracts';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../personalization/shared/object-storage/object-storage.port';
import {
  ENGRAVING_ASSET_PORT,
  type EngravingAssetPort,
} from '../../../personalization/placement/application/engraving-asset.port';
import { checksumLockedSvg } from './work-order-engraving';
import {
  JEWELER_AUTHORIZATION,
  WORK_ORDER_REPOSITORY,
  type JewelerAuthorization,
  type WorkOrderRepository,
} from './work-order.repository';

@Injectable()
export class WorkOrderLaserUseCases {
  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly repository: WorkOrderRepository,
    @Inject(JEWELER_AUTHORIZATION) private readonly iam: JewelerAuthorization,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    @Inject(ENGRAVING_ASSET_PORT)
    private readonly engraving: EngravingAssetPort,
  ) {}

  async authorize(request: AuthorizeLaserExecutionRequest, actorId: string) {
    if (!isUUID(request.workOrderId) || !isUUID(request.stepId))
      throw new BadRequestException('Invalid laser step');
    await this.iam.requireEligible(actorId, true);
    const key = await this.repository.findLaserAssetKey(
      request.workOrderId,
      actorId,
    );
    const checksum = await checksumLockedSvg(this.storage, key);
    const result = await this.repository.authorizeLaserExecution(
      request.workOrderId,
      request.stepId,
      actorId,
      checksum,
    );
    return {
      ...result,
      svgUrl: await this.engraving.presignEngravingAsset(key),
    };
  }

  async record(request: RecordLaserExecutionRequest, actorId: string) {
    const evidence = request.evidence?.trim() || undefined;
    const method = request.depthMeasurementMethod?.trim() || undefined;
    const depth = request.measuredDepthMm;
    if (
      !isUUID(request.workOrderId) ||
      !isUUID(request.authorizationId) ||
      !['SUCCESS', 'FAILED', 'ABORTED'].includes(request.result) ||
      (request.result !== 'SUCCESS' && !evidence) ||
      (evidence?.length ?? 0) > 1000 ||
      (method?.length ?? 0) > 80 ||
      (request.machineCode?.length ?? 0) > 80 ||
      (depth !== undefined &&
        (!Number.isFinite(depth) ||
          depth < 0 ||
          depth > 99_999.999 ||
          !method)) ||
      (method && depth === undefined)
    ) {
      throw new BadRequestException('Invalid laser execution evidence');
    }
    await this.iam.requireEligible(actorId, true);
    const key = await this.repository.findLaserAssetKey(
      request.workOrderId,
      actorId,
    );
    return this.repository.recordLaserExecution(
      { ...request, evidence, depthMeasurementMethod: method },
      actorId,
      await checksumLockedSvg(this.storage, key),
    );
  }
}
