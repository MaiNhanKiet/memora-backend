import { Metadata } from '@grpc/grpc-js';
import { InterceptorsConsumer } from '@nestjs/core/interceptors';
import { lastValueFrom, type Observable } from 'rxjs';
import {
  getActorContext,
  getClientIp,
  getRequestId,
} from '../correlation/correlation-context';
import { LoggingInterceptor } from './logging.interceptor';

const REQUEST_ID = 'b7d1f0a2-6c1e-4f0e-9d2b-0a1b2c3d4e5f';
const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('LoggingInterceptor on gRPC', () => {
  it('gives the handler the request id, the actor and the client address', async () => {
    const metadata = new Metadata();
    metadata.set('x-request-id', REQUEST_ID);
    metadata.set('x-actor-type', 'USER');
    metadata.set('x-actor-id', USER_ID);
    metadata.set('x-client-ip', '203.0.113.10');

    // The real consumer: it binds the handler to the context of `next.handle()`.
    const result = (await new InterceptorsConsumer().intercept(
      [new LoggingInterceptor()],
      [{}, metadata],
      { constructor: class Controller {} },
      function handler() {},
      async () => {
        await Promise.resolve();
        return {
          requestId: getRequestId(),
          actorId: getActorContext().actorId,
          clientIp: getClientIp(),
        };
      },
      'rpc',
    )) as Observable<unknown>;

    await expect(lastValueFrom(result)).resolves.toEqual({
      requestId: REQUEST_ID,
      actorId: USER_ID,
      clientIp: '203.0.113.10',
    });
  });
});
