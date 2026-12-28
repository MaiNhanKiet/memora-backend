import { Logger, RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHttpValidationPipe, HttpExceptionFilter } from '@app/common';
import type { NodeEnvName } from '@app/config';
import {
  createMemoraLogger,
  requestIdMiddleware,
  setClientIp,
} from '@app/logger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import {
  CORS_ALLOWED_HEADERS,
  CORS_ALLOWED_METHODS,
  CORS_EXPOSED_HEADERS,
  resolveCorsOrigin,
} from './config/cors.policy';
import { PUBLIC_SERVER_ERROR_MESSAGES } from './config/public-server-errors';
import { setupSwagger } from './config/swagger.config';
import { applyTrustProxy } from './config/trust-proxy';
import {
  clientIpOf,
  createTrustedClientIpMiddleware,
} from './common/http/trusted-client-ip';
import { variantBatchBodyMiddleware } from './modules/catalog/middleware/variant-batch-body.middleware';
import { captureAttemptBodyMiddleware } from './modules/personalization/fingerprint-capture/middleware/capture-attempt-body.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  const configService = app.get(ConfigService);
  const port = configService.getOrThrow<number>('apiGateway.port');
  const nodeEnv = configService.getOrThrow<NodeEnvName>('apiGateway.nodeEnv');
  const corsAllowedOrigins = configService.getOrThrow<string[]>(
    'apiGateway.corsAllowedOrigins',
  );
  const trustProxyHops =
    configService.get<false | number>('apiGateway.trustProxyHops') ?? false;

  app.useLogger(
    createMemoraLogger({
      service: 'api-gateway',
      domain: 'gateway',
      nodeEnv,
    }),
  );
  applyTrustProxy((key, value) => {
    app.set(key, value);
  }, trustProxyHops);
  app.use(requestIdMiddleware);
  // FE review 10/12 item 10: signed browser IP forwarded by the Next.js server.
  app.use(
    createTrustedClientIpMiddleware(
      configService.get<string>('apiGateway.trustedClientIpSecret'),
    ),
  );
  // Audit events of the services carry it (`x-client-ip` in the gRPC metadata).
  app.use((request: Request, _response: Response, next: NextFunction) => {
    setClientIp(clientIpOf(request));
    next();
  });
  app.use(cookieParser());
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean | string) => void,
    ) => {
      if (origin === undefined || origin.length === 0) {
        callback(null, true);
        return;
      }
      callback(null, resolveCorsOrigin(origin, corsAllowedOrigins));
    },
    credentials: true,
    methods: [...CORS_ALLOWED_METHODS],
    allowedHeaders: [...CORS_ALLOWED_HEADERS],
    exposedHeaders: [...CORS_EXPOSED_HEADERS],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
  // PERSO-045: raw body with its own 300 KB limit, read before Nest's JSON parser (100 KB).
  app.use(captureAttemptBodyMiddleware);
  app.use(variantBatchBodyMiddleware);
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });
  app.useGlobalPipes(createHttpValidationPipe());
  app.useGlobalFilters(
    new HttpExceptionFilter({
      publicServerErrorMessages: PUBLIC_SERVER_ERROR_MESSAGES,
    }),
  );
  setupSwagger(app, configService);
  app.enableShutdownHooks();

  await app.listen(port);
  Logger.log(`API Gateway running on port ${port}`, 'Bootstrap');
}

void bootstrap();
