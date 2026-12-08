import type {
  DataRightsCase,
  DecideDataRightsRequest,
  SubmitDataRightsRequest,
} from '@app/contracts';

export const DATA_RIGHTS_REPOSITORY = Symbol('DATA_RIGHTS_REPOSITORY');

export interface DataRightsRepository {
  submit(
    input: Omit<SubmitDataRightsRequest, 'actor'> & {
      customerIdentityId: string;
      userId?: string;
    },
  ): Promise<DataRightsCase>;
  list(
    page: number,
    limit: number,
    status?: string,
  ): Promise<{
    items: DataRightsCase[];
    total: number;
  }>;
  get(caseId: string): Promise<DataRightsCase>;
  decide(
    input: Omit<DecideDataRightsRequest, 'actor' | 'expectedRevision'> & {
      expectedRevision: number;
      adminId: string;
    },
  ): Promise<DataRightsCase>;
}
