import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { status as GrpcStatus } from '@grpc/grpc-js';
import {
  createHttpValidationPipe,
  HttpExceptionFilter,
  mapHttpStatusToGrpc,
} from '@app/common';
import { IAM_ERROR } from '@app/contracts';
import type { NextFunction, Request, Response } from 'express';
import { throwError } from 'rxjs';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PUBLIC_SERVER_ERROR_MESSAGES } from '../../config/public-server-errors';
import { IAM_GRPC_CLIENT, IamGrpcClient } from './clients/iam-grpc.client';
import { GuestIdentityController } from './guest-identity/controllers/guest-identity.controller';
import { MeController } from './me/controllers/me.controller';

/** docs/plans/active/iam-v3-auth.md section 3. A new code does not compile until it is here. */
const HTTP_STATUS_OF: Record<keyof typeof IAM_ERROR, number> = {
  EMAIL_ALREADY_REGISTERED: 409,
  REGISTRATION_CODE_INVALID: 400,
  GUEST_ACCESS_INVALID: 401,
  GUEST_PROFILE_CHANGED: 409,
  GUEST_PROFILE_LOCKED: 403,
  EMAIL_CODE_INVALID: 400,
  PHONE_PROOF_INVALID: 401,
  PHONE_VERIFICATION_UNAVAILABLE: 503,
  PHONE_IN_USE: 409,
  CUSTOMER_ACCOUNT_REQUIRED: 409,
  GUEST_CANNOT_HAVE_ROLE: 409,
  CANNOT_MANAGE_OWN_ACCOUNT: 403,
  STAFF_ACCOUNT_REQUIRED: 409,
};

describe('IAM error codes at the HTTP edge', () => {
  let app: INestApplication<App>;
  const iamFails = jest.fn();

  beforeAll(async () => {
    const service = {
      verifyMyPhone: iamFails,
      confirmGuestIdentityVerification: iamFails,
    };
    const module = await Test.createTestingModule({
      controllers: [GuestIdentityController, MeController],
      providers: [
        IamGrpcClient,
        { provide: IAM_GRPC_CLIENT, useValue: { getService: () => service } },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'unit-test-grpc-secret' },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, { user: { accessCredential: 'access' } });
      next();
    });
    app.useGlobalPipes(createHttpValidationPipe());
    app.useGlobalFilters(
      new HttpExceptionFilter({
        publicServerErrorMessages: PUBLIC_SERVER_ERROR_MESSAGES,
      }),
    );
    await app.init();
  });

  afterAll(() => app.close());

  /** What grpc-js gives the client for a failed call. */
  function failWith(code: GrpcStatus, details: string) {
    iamFails.mockReturnValue(
      throwError(() =>
        Object.assign(new Error(`${code} ${GrpcStatus[code]}: ${details}`), {
          code,
          details,
        }),
      ),
    );
  }

  const ROUTES = ['/me/phone/verify', '/guest/phone/verify'];
  const send = (route: string) =>
    request(app.getHttpServer())
      .post(route)
      .send({ firebaseIdToken: 'firebase-id-token' });

  it.each(Object.entries(HTTP_STATUS_OF))(
    '%s reaches the client as the message of a %i',
    async (code, httpStatus) => {
      failWith(mapHttpStatusToGrpc(httpStatus), code);

      for (const route of ROUTES) {
        const response = await send(route);

        expect(response.body).toMatchObject({
          statusCode: httpStatus,
          message: code,
        });
        expect(response.status).toBe(httpStatus);
      }
    },
  );

  it('does not report phone verification as off when IAM itself is down', async () => {
    failWith(GrpcStatus.UNAVAILABLE, 'connect ECONNREFUSED 127.0.0.1:50051');

    for (const route of ROUTES) {
      const response = await send(route);

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({ message: 'Internal server error' });
    }
  });
});
