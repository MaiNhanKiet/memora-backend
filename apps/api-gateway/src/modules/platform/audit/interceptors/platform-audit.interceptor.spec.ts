import {
  Body,
  ConflictException,
  Controller,
  Get,
  Logger,
  Module,
  Param,
  Post,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { HttpExceptionFilter } from '@app/common';
import type { PlatformAuditJob } from '@app/contracts';
import { FailSafeQueueProducer } from '@app/queue';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  BullMqPlatformAuditPublisher,
  PLATFORM_AUDIT_PUBLISHER,
  type PlatformAuditPublisher,
} from '../queue/platform-audit.publisher';
import { PlatformAuditInterceptor } from './platform-audit.interceptor';

const USER = '11111111-1111-4111-8111-111111111111';
const ORDER = '33333333-3333-4333-8333-333333333333';

@Controller('orders')
class OrdersTestController {
  @Get()
  list(): string[] {
    return [];
  }

  @Post(':orderId/cancel')
  cancel(@Param('orderId') orderId: string): { orderId: string } {
    return { orderId };
  }

  @Post(':orderId/conflict')
  conflict(): never {
    throw new ConflictException('ASSIGNMENT_CHANGED:abc');
  }

  @Post(':orderId/unavailable')
  unavailable(): never {
    throw new ServiceUnavailableException();
  }

  @Post(':orderId/crash')
  crash(): never {
    throw new Error('database password leaked in message');
  }
}

@Controller('auth')
class AuthTestController {
  @Post('login')
  login(@Body() body: unknown): unknown {
    return body;
  }
}

class CollectingPublisher implements PlatformAuditPublisher {
  enabled = true;
  readonly jobs: PlatformAuditJob[] = [];
  throwOnPublish = false;

  publish(job: PlatformAuditJob): void {
    if (this.throwOnPublish) throw new Error('queue exploded');
    this.jobs.push(job);
  }
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('PlatformAuditInterceptor', () => {
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;
  const publisher = new CollectingPublisher();

  beforeAll(async () => {
    @Module({
      controllers: [OrdersTestController, AuthTestController],
      providers: [
        { provide: PLATFORM_AUDIT_PUBLISHER, useValue: publisher },
        PlatformAuditInterceptor,
        { provide: APP_INTERCEPTOR, useExisting: PlatformAuditInterceptor },
      ],
    })
    class TestModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [TestModule],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    // Stands in for JwtAuthGuard: the verified principal only.
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.headers['x-test-user'] === '1') {
        (req as Request & { user?: unknown }).user = { userId: USER };
      }
      next();
    });
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    publisher.jobs.length = 0;
    publisher.throwOnPublish = false;
  });

  it('records a successful write with actor, action, entity and redacted body', async () => {
    await request(server())
      .post(`/orders/${ORDER}/cancel?token=secret-query`)
      .set('x-test-user', '1')
      .set('user-agent', 'jest-agent')
      .set('authorization', 'Bearer should-never-be-stored')
      .send({ reason: 'changed mind', password: 'hunter2' })
      .expect(201);
    await settle();

    expect(publisher.jobs).toHaveLength(1);
    const job = publisher.jobs[0];
    expect(job).toMatchObject({
      source: 'gateway',
      actorUserId: USER,
      action: 'POST /orders/:orderId/cancel',
      entityType: 'orders',
      entityId: ORDER,
      resultStatus: 'SUCCESS',
      changeSummary: { reason: 'changed mind', password: '[REDACTED]' },
      metadata: { httpStatus: 201, actorType: 'USER' },
      userAgent: 'jest-agent',
    });
    const serialized = JSON.stringify(job);
    expect(serialized).not.toContain('secret-query');
    expect(serialized).not.toContain('should-never-be-stored');
    expect(serialized).not.toContain('hunter2');
  });

  it('records the final status and stable code of an error mapped by the filter', async () => {
    await request(server())
      .post(`/orders/${ORDER}/conflict`)
      .set('x-test-user', '1')
      .send({})
      .expect(409);
    await request(server())
      .post(`/orders/${ORDER}/unavailable`)
      .set('x-test-user', '1')
      .send({})
      .expect(503);
    await request(server())
      .post(`/orders/${ORDER}/crash`)
      .set('x-test-user', '1')
      .send({})
      .expect(500);
    await settle();

    expect(publisher.jobs.map((job) => job.metadata)).toEqual([
      expect.objectContaining({
        httpStatus: 409,
        errorCode: 'CONFLICT',
        errorReason: 'ASSIGNMENT_CHANGED',
      }),
      expect.objectContaining({
        httpStatus: 503,
        errorCode: 'SERVICE_UNAVAILABLE',
      }),
      expect.objectContaining({ httpStatus: 500, errorCode: 'INTERNAL_ERROR' }),
    ]);
    expect(publisher.jobs.every((job) => job.resultStatus === 'FAILURE')).toBe(
      true,
    );
    expect(JSON.stringify(publisher.jobs)).not.toContain('database password');
  });

  it('does not record reads, excluded routes or anonymous 401', async () => {
    await request(server()).get('/orders').expect(200);
    await request(server())
      .post('/auth/login')
      .send({ email: 'a@b.c', password: 'x' })
      .expect(201);
    await settle();
    expect(publisher.jobs).toHaveLength(0);
  });

  it('never blocks or changes the response when publishing fails', async () => {
    publisher.throwOnPublish = true;
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const response = await request(server())
      .post(`/orders/${ORDER}/cancel`)
      .set('x-test-user', '1')
      .set('x-request-id', 'req-audit-1')
      .send({})
      .expect(201);
    await settle();
    expect(response.body).toEqual({ orderId: ORDER });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('requestId=req-audit-1'),
    );
    errorSpy.mockRestore();
  });
});

describe('BullMqPlatformAuditPublisher', () => {
  it('logs a lost event with requestId and auditId when Redis rejects, without throwing', async () => {
    const add = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const producer = {
      add,
      close: jest.fn().mockResolvedValue(undefined),
    } as unknown as FailSafeQueueProducer;
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const publisher = new BullMqPlatformAuditPublisher(
      {
        host: 'localhost',
        port: 6379,
        password: 'unused-password-16',
        db: 2,
        cluster: false,
        prefix: 'memora:bull',
        defaultAttempts: 3,
        defaultBackoffMs: 1000,
      },
      producer,
    );
    expect(() =>
      publisher.publish({
        auditId: '55555555-5555-4555-8555-555555555555',
        source: 'gateway',
        occurredAt: '2026-12-10T00:00:00.000Z',
        action: 'POST /orders',
        entityType: 'orders',
        resultStatus: 'SUCCESS',
        requestId: 'req-9',
      }),
    ).not.toThrow();
    await settle();
    expect(add).toHaveBeenCalledWith(
      'record',
      expect.objectContaining({
        auditId: '55555555-5555-4555-8555-555555555555',
      }),
      expect.objectContaining({
        jobId: '55555555-5555-4555-8555-555555555555',
        attempts: 5,
      }),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'requestId=req-9 auditId=55555555-5555-4555-8555-555555555555',
      ),
    );
    errorSpy.mockRestore();
  });
});
