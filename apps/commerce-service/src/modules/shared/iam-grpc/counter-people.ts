import { Inject, Injectable, Logger } from '@nestjs/common';
import { status as GrpcStatus, type Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import { isRecord, type OutboundGrpcConnection } from '@app/common';
import {
  CLAIM_REASONS,
  IAM_ERROR,
  type ConfirmRequesterRequest,
  type ConfirmRequesterResponse,
} from '@app/contracts';
import { outage } from '../outage';
import { Refusal } from '../refusal';
import { codeOf } from '../experience-grpc/asset-files';
import { IAM_GRPC } from './iam-grpc.token';

const IAM_TIMEOUT_MS = 5000;

interface PeopleClient {
  confirmRequester(
    request: ConfirmRequesterRequest,
    metadata: Metadata,
  ): Observable<ConfirmRequesterResponse>;
}

/** What IAM refuses and the staff can do something about. */
const PASSED_ON: readonly string[] = [
  IAM_ERROR.EMAIL_CODE_INVALID,
  IAM_ERROR.GUEST_PROFILE_LOCKED,
  IAM_ERROR.GUEST_PROFILE_CHANGED,
];

/** Who stands at the counter. IAM owns people; only the id comes back. */
@Injectable()
export class CounterPeople {
  private readonly logger = new Logger(CounterPeople.name);

  constructor(@Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection) {}

  /**
   * Uses the code, once. Refused with a code of IAM_ERROR, or with DATA_INVALID for a name or a phone IAM
   * does not take. 503 `CLAIM_IDENTITY_UNAVAILABLE` when IAM does not answer.
   */
  async confirm(request: ConfirmRequesterRequest): Promise<string> {
    try {
      const { userId } = await firstValueFrom(
        this.iam
          .service<PeopleClient>('IamService')
          .confirmRequester(request, this.iam.metadata())
          .pipe(timeout(IAM_TIMEOUT_MS)),
      );
      return userId;
    } catch (error: unknown) {
      const { code, details } = isRecord(error) ? error : {};
      if (typeof details === 'string' && PASSED_ON.includes(details)) {
        throw new Refusal(details);
      }
      if (code === GrpcStatus.INVALID_ARGUMENT) {
        throw new Refusal(CLAIM_REASONS.DATA_INVALID, [
          {
            code: 'VALUE_INVALID',
            message: 'Tên hoặc số điện thoại của khách không hợp lệ',
            field: 'requester',
          },
        ]);
      }
      this.logger.error(
        `${CLAIM_REASONS.IDENTITY_UNAVAILABLE} (${codeOf(error)})`,
      );
      throw outage(CLAIM_REASONS.IDENTITY_UNAVAILABLE);
    }
  }
}
