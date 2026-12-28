import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  BLANK_SERVICE_NAME,
  type BlankGeneration,
  type BlankGenerationRequest,
  type BlankVersionRequest,
  type Design,
  type DesignRequest,
  type ShapeMessageRequest,
  type ShapeTalk,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { BlankGenerationUseCases } from '../application/blank-generation.use-cases';
import { SelectBlankVersionUseCase } from '../application/select-blank-version.use-case';
import { ShapeTalkUseCases } from '../application/shape-talk.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class BlankGrpcController {
  constructor(
    private readonly talks: ShapeTalkUseCases,
    private readonly generations: BlankGenerationUseCases,
    private readonly versions: SelectBlankVersionUseCase,
  ) {}

  @GrpcMethod(BLANK_SERVICE_NAME, 'GetShapeTalk')
  getShapeTalk(request: DesignRequest): Promise<ShapeTalk> {
    return this.talks.get(request);
  }

  @GrpcMethod(BLANK_SERVICE_NAME, 'SendShapeMessage')
  sendShapeMessage(request: ShapeMessageRequest): Promise<ShapeTalk> {
    return this.talks.send(request);
  }

  @GrpcMethod(BLANK_SERVICE_NAME, 'StartBlankGeneration')
  startBlankGeneration(
    request: BlankGenerationRequest,
  ): Promise<BlankGeneration> {
    return this.generations.start(request);
  }

  @GrpcMethod(BLANK_SERVICE_NAME, 'GetBlankGeneration')
  getBlankGeneration(request: DesignRequest): Promise<BlankGeneration> {
    return this.generations.get(request);
  }

  @GrpcMethod(BLANK_SERVICE_NAME, 'SelectBlankVersion')
  selectBlankVersion(request: BlankVersionRequest): Promise<Design> {
    return this.versions.select(request);
  }
}
