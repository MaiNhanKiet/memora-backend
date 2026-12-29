import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '@app/common';
import {
  MemoryCardParamDto,
  MemoryPinBodyDto,
} from '../../cards/dto/memory-cards.request.dto';
import type { SharedMemoryDto } from '../../cards/dto/memory-cards.response.dto';
import { toSharedMemoryDto } from '../../cards/mappers/memory-cards-http.mapper';
import { MemoryGrpcClient } from '../../clients/memory-grpc.client';
import {
  ApiGetSharedMemoryDocs,
  ApiUnlockSharedMemoryDocs,
} from '../docs/memory-sharing.swagger';
import type { MemoryUnlockDto } from '../dto/memory-sharing.dto';

/** Whoever has the link and the PIN (MEM-04). */
@ApiTags('memory-shared')
@Controller('memory/shared-cards')
export class SharedMemoryCardsController {
  constructor(private readonly memories: MemoryGrpcClient) {}

  @Public()
  @Post(':cardId/unlock')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'private, no-store')
  @ApiUnlockSharedMemoryDocs()
  unlock(
    @Param() { cardId }: MemoryCardParamDto,
    @Body() { pin }: MemoryPinBodyDto,
  ): Promise<MemoryUnlockDto> {
    return this.memories.unlock({ memoryId: cardId, pin });
  }

  @Public()
  @Get(':cardId/contents')
  @Header('Cache-Control', 'private, no-store')
  @ApiGetSharedMemoryDocs()
  async content(
    @Param() { cardId }: MemoryCardParamDto,
    @Headers('x-memory-unlock') unlockToken = '',
  ): Promise<SharedMemoryDto> {
    return toSharedMemoryDto(
      await this.memories.getShared({ memoryId: cardId, unlockToken }),
    );
  }
}
