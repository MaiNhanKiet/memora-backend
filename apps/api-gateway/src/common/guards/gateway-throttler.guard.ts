import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { clientIpOf } from '../http/trusted-client-ip';

/** Rate limits per client IP: the signed browser IP of a trusted server, else `req.ip`. */
@Injectable()
export class GatewayThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    return Promise.resolve(clientIpOf(req) ?? 'unknown');
  }
}
