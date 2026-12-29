import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '@app/common';
import { AR_FRAME_MAX_BYTES, AR_FRAME_REASONS } from '@app/contracts';
import { MemoryPinBodyDto } from '../../cards/dto/memory-cards.request.dto';
import type { SharedMemoryDto } from '../../cards/dto/memory-cards.response.dto';
import { toSharedMemoryDto } from '../../cards/mappers/memory-cards-http.mapper';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiGetScannedMemoryDocs,
  ApiScanRingDocs,
  ApiUnlockScannedMemoryDocs,
} from '../docs/memory-sharing.swagger';
import {
  ScanTokenParamDto,
  type MemoryUnlockDto,
  type RingScanDto,
} from '../dto/memory-sharing.dto';
import { toRingScanDto } from '../mappers/memory-sharing-http.mapper';

const FRAME_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png']);

/** Whoever has the ring before the camera, and the PIN (MEM-04). */
@ApiTags('memory-shared')
@Controller('memory/ar-scan')
export class RingScanController {
  constructor(private readonly memories: MemoryGrpcClient) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('frame', {
      limits: { fileSize: AR_FRAME_MAX_BYTES, files: 1 },
    }),
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiScanRingDocs()
  async scan(
    @UploadedFile() frame?: { buffer: Buffer; mimetype: string },
  ): Promise<RingScanDto> {
    if (!frame || !FRAME_TYPES.has(frame.mimetype)) {
      throw new BadRequestException(AR_FRAME_REASONS.INVALID);
    }
    return toRingScanDto(await this.memories.scan({ frame: frame.buffer }));
  }

  @Public()
  @Post(':scanToken/unlock')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockScannedMemoryDocs()
  unlock(
    @Param() { scanToken }: ScanTokenParamDto,
    @Body() { pin }: MemoryPinBodyDto,
  ): Promise<MemoryUnlockDto> {
    return this.memories.unlockScanned({ scanToken, pin });
  }

  @Public()
  @Get(':scanToken')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetScannedMemoryDocs()
  async content(
    @Param() { scanToken }: ScanTokenParamDto,
    @Headers('x-memory-unlock') unlockToken = '',
  ): Promise<SharedMemoryDto> {
    return toSharedMemoryDto(
      await this.memories.getScanned({ scanToken, unlockToken }),
    );
  }
}
