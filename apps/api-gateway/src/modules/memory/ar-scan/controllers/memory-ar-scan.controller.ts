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
import { AR_FRAME_MAX_BYTES } from '@app/contracts';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import { MemoryUnlockDto } from '../../contents/dto/memory-content.dto';
import { withCardTemplate } from '../../templates/mappers/memory-template-http.mapper';
import {
  ApiGetMemoryByArScanDocs,
  ApiScanMemoryArDocs,
  ApiUnlockMemoryByArScanDocs,
} from '../docs/memory-ar-scan.swagger';
import type { MemoryArScanResponseDto } from '../dto/memory-ar-scan.dto';

const FRAME_TYPES: ReadonlySet<string> = new Set(['image/jpeg', 'image/png']);
const SCAN_TOKEN = /^[a-f0-9]{64}$/;

function requireScanToken(value: string): string {
  if (!SCAN_TOKEN.test(value)) {
    throw new BadRequestException('INVALID_SCAN_TOKEN');
  }
  return value;
}

/** AR scan (2026-12-11, Kiệt): anyone scans a ring; the card's PIN still guards its contents. */
@ApiTags('Memory AR Scan')
@Controller('memory/ar-scan')
export class MemoryArScanController {
  constructor(private readonly memoryClient: MemoryGrpcClient) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  // About one frame a second with one request in flight (Kiệt, 2026-12-11).
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('frame', {
      limits: { fileSize: AR_FRAME_MAX_BYTES, files: 1 },
    }),
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiScanMemoryArDocs()
  async scan(
    @UploadedFile() frame?: { buffer: Buffer; mimetype: string },
  ): Promise<MemoryArScanResponseDto> {
    if (!frame || !FRAME_TYPES.has(frame.mimetype)) {
      throw new BadRequestException('AR_FRAME_INVALID');
    }
    const result = await this.memoryClient.scanMemoryAr({
      frame: frame.buffer,
    });
    return { ...result, quad: result.quad ?? [] };
  }

  @Public()
  @Post(':scanToken/unlock')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockMemoryByArScanDocs()
  unlock(@Param('scanToken') scanToken: string, @Body() body: MemoryUnlockDto) {
    return this.memoryClient.unlockMemoryByArScan({
      scanToken: requireScanToken(scanToken),
      pin: body.pin,
    });
  }

  @Public()
  @Get(':scanToken')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetMemoryByArScanDocs()
  async getContents(
    @Param('scanToken') scanToken: string,
    @Headers('x-memory-unlock') unlockToken?: string,
  ) {
    return withCardTemplate(
      await this.memoryClient.getMemoryByArScan({
        scanToken: requireScanToken(scanToken),
        unlockToken,
      }),
    );
  }
}
