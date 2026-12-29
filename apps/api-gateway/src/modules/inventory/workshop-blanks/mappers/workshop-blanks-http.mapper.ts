import { toSafeInt64 } from '@app/common';
import type { WorkshopBlank, WorkshopPerson } from '@app/contracts';
import { toFileDto } from '../../../catalog/shared/mappers/catalog-http.mapper';
import type {
  WorkshopBlankDto,
  WorkshopPersonDto,
} from '../dto/workshop-blanks.dto';

export function toWorkshopBlankDto(blank: WorkshopBlank): WorkshopBlankDto {
  const { quoted } = blank;
  return {
    workshopBlankId: blank.workshopBlankId ?? null,
    status: blank.status,
    ringInWork: blank.ringInWork ?? false,
    claimId: blank.claimId ?? null,
    claimCode: blank.claimCode ?? null,
    ringItemComponentId: blank.ringItemComponentId,
    orderId: blank.orderId,
    orderCode: blank.orderCode,
    ringItemId: blank.ringItemId,
    itemNo: blank.itemNo,
    templateName: blank.templateName,
    materialName: blank.materialName,
    ringSizeCode: blank.ringSizeCode,
    model: blank.model ? toFileDto(blank.model) : null,
    quoted: {
      supplierName: quoted.supplierName ?? null,
      unitCostVnd: toVnd(quoted.unitCostVnd),
      leadTimeDays: quoted.leadTimeDays ?? null,
      weightG: quoted.weightG ?? null,
      bandWidthMm: quoted.bandWidthMm ?? null,
      bandThicknessMm: quoted.bandThicknessMm ?? null,
      faceWidthMm: quoted.faceWidthMm ?? null,
      promisedDate: quoted.promisedDate ?? null,
    },
    supplierName: blank.supplierName ?? null,
    unitCostVnd: toVnd(blank.unitCostVnd),
    cadReference: blank.cadReference ?? null,
    expectedAt: blank.expectedAt ?? null,
    checkedAt: blank.checkedAt ?? null,
    checkedBy: toPersonDto(blank.checkedBy),
    reason: blank.reason ?? null,
    orderedBy: toPersonDto(blank.orderedBy),
    createdAt: blank.createdAt ?? null,
    updatedAt: blank.updatedAt ?? null,
  };
}

function toPersonDto(
  person: WorkshopPerson | null | undefined,
): WorkshopPersonDto | null {
  return person ? { userId: person.userId, fullName: person.fullName } : null;
}

function toVnd(amount: string | null | undefined): number | null {
  return amount === undefined || amount === null ? null : toSafeInt64(amount);
}
