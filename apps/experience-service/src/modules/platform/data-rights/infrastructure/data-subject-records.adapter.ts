import { Inject, Injectable } from '@nestjs/common';
import { status as GrpcStatus, type Metadata } from '@grpc/grpc-js';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  COMMERCE_DATA_RIGHTS_SERVICE_NAME,
  PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME,
  PERSONALIZATION_ERASURE_OUTCOMES,
  type CommerceDataRightsServiceClient,
  type DataSubjectProfileExport,
  type ErasePersonalizationDataResult,
  type ExportDataSubjectProfileRequest,
  type PersonalizationDataRightsServiceClient,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import { IAM_GRPC } from '../../../shared/iam-grpc/iam-grpc.module';
import { OPERATIONS_GRPC } from '../../../shared/operations-grpc/operations-grpc.module';
import {
  DataSubjectRecordsError,
  type DataSubjectRecordsPort,
} from '../application/data-subject-records.port';

interface IamDataSubjectClient {
  exportDataSubjectProfile(
    request: ExportDataSubjectProfileRequest,
    metadata: Metadata,
  ): Observable<DataSubjectProfileExport>;
}

/** Exports read a whole customer history; erasure deletes files. Both get a generous wait. */
const EXPORT_RPC_TIMEOUT_MS = 60_000;
const ERASE_RPC_TIMEOUT_MS = 300_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

function grpcCode(error: unknown): number | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'number' ? code : undefined;
}

/**
 * DATA-01 (WP-C3): calls the data-subject RPCs of IAM, Commerce and Operations with their
 * internal secrets. Failures become a stable step code (`<SERVICE>_UNAVAILABLE`,
 * `<SERVICE>_NOT_FOUND`, `<SERVICE>_REJECTED`); the request then ends FAILED and can be started
 * again.
 */
@Injectable()
export class DataSubjectRecordsAdapter implements DataSubjectRecordsPort {
  constructor(
    @Inject(IAM_GRPC) private readonly iam: OutboundGrpcConnection,
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
    @Inject(OPERATIONS_GRPC)
    private readonly operations: OutboundGrpcConnection,
  ) {}

  async exportAccount(customerIdentityId: string) {
    const result = await this.call('IAM', this.iam, EXPORT_RPC_TIMEOUT_MS, () =>
      this.iam
        .service<IamDataSubjectClient>('IamService')
        .exportDataSubjectProfile({ customerIdentityId }, this.iam.metadata()),
    );
    return {
      dataJson: result.dataJson,
      ...(result.verifiedEmail ? { verifiedEmail: result.verifiedEmail } : {}),
    };
  }

  async exportOrders(customerIdentityId: string) {
    const result = await this.call(
      'COMMERCE',
      this.commerce,
      EXPORT_RPC_TIMEOUT_MS,
      () =>
        this.commerce
          .service<CommerceDataRightsServiceClient>(
            COMMERCE_DATA_RIGHTS_SERVICE_NAME,
          )
          .exportDataSubject({ customerIdentityId }, this.commerce.metadata()),
    );
    return { dataJson: result.dataJson };
  }

  async exportOperations(customerIdentityId: string) {
    const result = await this.call(
      'OPERATIONS',
      this.operations,
      EXPORT_RPC_TIMEOUT_MS,
      () =>
        this.operationsClient().exportDataSubject(
          { customerIdentityId },
          this.operations.metadata(),
        ),
    );
    return { dataJson: result.dataJson, files: result.files ?? [] };
  }

  async erasePersonalization(
    customerIdentityId: string,
    requestId: string,
  ): Promise<ErasePersonalizationDataResult> {
    const result = await this.call(
      'OPERATIONS',
      this.operations,
      ERASE_RPC_TIMEOUT_MS,
      () =>
        this.operationsClient().erasePersonalizationData(
          { customerIdentityId, requestId },
          this.operations.metadata(),
        ),
    );
    if (!PERSONALIZATION_ERASURE_OUTCOMES.includes(result.outcome))
      throw new DataSubjectRecordsError('OPERATIONS_INVALID_RESPONSE');
    return result;
  }

  async downloadFile(
    url: string,
    maxBytes: number,
  ): Promise<Uint8Array | undefined> {
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } catch {
      throw new DataSubjectRecordsError('OPERATIONS_FILE_UNAVAILABLE');
    }
    if (response.status === 404) return undefined;
    if (!response.ok)
      throw new DataSubjectRecordsError('OPERATIONS_FILE_UNAVAILABLE');
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes)
      throw new DataSubjectRecordsError('EXPORT_TOO_LARGE');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes)
      throw new DataSubjectRecordsError('EXPORT_TOO_LARGE');
    return bytes;
  }

  private operationsClient(): PersonalizationDataRightsServiceClient {
    return this.operations.service<PersonalizationDataRightsServiceClient>(
      PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME,
    );
  }

  private async call<T>(
    target: 'IAM' | 'COMMERCE' | 'OPERATIONS',
    connection: OutboundGrpcConnection,
    timeoutMs: number,
    invoke: () => Observable<T>,
  ): Promise<T> {
    if (!connection.isConfigured)
      throw new DataSubjectRecordsError(`${target}_UNAVAILABLE`);
    try {
      return await firstValueFrom(invoke().pipe(timeout(timeoutMs)));
    } catch (error: unknown) {
      const code = grpcCode(error);
      if (code === GrpcStatus.NOT_FOUND)
        throw new DataSubjectRecordsError(`${target}_NOT_FOUND`);
      if (
        code === GrpcStatus.INVALID_ARGUMENT ||
        code === GrpcStatus.FAILED_PRECONDITION
      )
        throw new DataSubjectRecordsError(`${target}_REJECTED`);
      throw new DataSubjectRecordsError(`${target}_UNAVAILABLE`);
    }
  }
}
