import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  parseVerifiedActor,
  ReasonedException,
  requireUserActor,
} from '@app/common';
import {
  CARE_SERVICE_LIMITS,
  CARE_SERVICE_REASONS,
  CARE_SERVICE_TYPES,
  type CareService,
  type CareServiceCreateRequest,
  type CareServiceListRequest,
  type CareServiceListResponse,
  type CareServiceType,
  type CareServiceUpdateRequest,
} from '@app/contracts';
import {
  answerRefusals,
  Refusal,
  type RefusalTexts,
} from '../../../shared/refusal';
import { invalid } from '../../../shared/ring-configuration';
import {
  SERVICE_PRICES,
  type PricedService,
  type ServicePrices,
} from './service-prices.port';

const { CODE_TAKEN, DATA_INVALID, NOT_FOUND, PRICE_REQUIRED } =
  CARE_SERVICE_REASONS;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/;

const TEXTS: RefusalTexts = {
  [NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy dịch vụ này.',
  },
  [CODE_TAKEN]: {
    status: HttpStatus.CONFLICT,
    message: 'Mã dịch vụ này đã có.',
  },
  [PRICE_REQUIRED]: {
    status: HttpStatus.PRECONDITION_FAILED,
    message: 'Dịch vụ tính phí cần có giá trước khi mở.',
  },
};

/** The price list. The Gateway has checked who may change it. */
@Injectable()
export class ServicesUseCases {
  constructor(
    @Inject(SERVICE_PRICES) private readonly services: ServicePrices,
  ) {}

  async list({
    all,
  }: CareServiceListRequest): Promise<CareServiceListResponse> {
    const services = await this.services.list({
      isActive: all ? undefined : true,
    });
    return { items: services.map(toView) };
  }

  async create({
    actor,
    ...request
  }: CareServiceCreateRequest): Promise<CareService> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const type = CARE_SERVICE_TYPES.find(
      (value) => value === request.serviceType,
    );
    if (!type) {
      throw refused('serviceType', `phải là ${CARE_SERVICE_TYPES.join(', ')}`);
    }
    const isPaid = type === 'PAID_MAINTENANCE';
    if (isPaid && !request.priceVnd) {
      throw refused('priceVnd', 'cần có cho dịch vụ tính phí');
    }
    const service = {
      code: readCode(request.code),
      name: readName(request.name),
      type,
      priceVnd: readPrice(request.priceVnd, type) ?? 0n,
      durationDays: readDays(request.durationDays) ?? 0,
      priceNote: readNote(request.priceNote) || undefined,
      isActive: true,
    };
    return answerRefusals(TEXTS, async () =>
      toView(await this.services.create(service, userId)),
    );
  }

  async update({
    actor,
    serviceId,
    ...request
  }: CareServiceUpdateRequest): Promise<CareService> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const update = {
      name: request.name === undefined ? undefined : readName(request.name),
      durationDays: readDays(request.durationDays),
      priceNote: readNote(request.priceNote),
      isActive: request.active,
    };
    return answerRefusals(TEXTS, async () => {
      if (!isUUID(serviceId)) throw new Refusal(NOT_FOUND);
      const saved = await this.services.update(
        serviceId,
        { ...update, priceVnd: readPrice(request.priceVnd) },
        userId,
        (before, after) => {
          readPrice(request.priceVnd, before.type);
          if (after.isActive && after.priceVnd === undefined) {
            throw new Refusal(PRICE_REQUIRED);
          }
        },
      );
      return toView(saved);
    });
  }
}

function readCode(value: string): string {
  const code = value?.trim().toUpperCase() ?? '';
  if (
    code.length > CARE_SERVICE_LIMITS.CODE_LENGTH ||
    !CODE_PATTERN.test(code)
  ) {
    throw refused(
      'code',
      `gồm chữ không dấu, số, gạch ngang hoặc gạch dưới, tối đa ${CARE_SERVICE_LIMITS.CODE_LENGTH} ký tự`,
    );
  }
  return code;
}

function readName(value: string): string {
  const name = value?.trim() ?? '';
  if (!name || name.length > CARE_SERVICE_LIMITS.NAME_LENGTH) {
    throw refused(
      'name',
      `cần được ghi rõ, tối đa ${CARE_SERVICE_LIMITS.NAME_LENGTH} ký tự`,
    );
  }
  return name;
}

function readNote(value: string | undefined): string | undefined {
  const note = value?.trim();
  if (note && note.length > CARE_SERVICE_LIMITS.NOTE_LENGTH) {
    throw refused(
      'priceNote',
      `tối đa ${CARE_SERVICE_LIMITS.NOTE_LENGTH} ký tự`,
    );
  }
  return note;
}

/** A paid service costs something, the others nothing. `type` is not known before the row is read. */
function readPrice(
  value: string | undefined,
  type?: CareServiceType,
): bigint | undefined {
  if (!value) return undefined;
  const isAmount =
    /^\d{1,12}$/.test(value) &&
    BigInt(value) <= BigInt(CARE_SERVICE_LIMITS.PRICE_VND);
  if (!isAmount) {
    throw refused(
      'priceVnd',
      `phải là số tiền từ 0 đến ${CARE_SERVICE_LIMITS.PRICE_VND} đồng`,
    );
  }
  const price = BigInt(value);
  if (type === 'PAID_MAINTENANCE' && price === 0n) {
    throw refused('priceVnd', 'phải lớn hơn 0 cho dịch vụ tính phí');
  }
  if (type && type !== 'PAID_MAINTENANCE' && price !== 0n) {
    throw refused('priceVnd', 'chỉ dành cho dịch vụ tính phí');
  }
  return price;
}

function readDays(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  const { DAYS } = CARE_SERVICE_LIMITS;
  if (!Number.isInteger(value) || value < 0 || value > DAYS) {
    throw refused('durationDays', `phải là số ngày từ 0 đến ${DAYS}`);
  }
  return value;
}

function refused(field: string, message: string): ReasonedException {
  return new ReasonedException(HttpStatus.BAD_REQUEST, DATA_INVALID, [
    invalid(field, message),
  ]);
}

function toView(service: PricedService): CareService {
  return {
    serviceId: service.id,
    code: service.code,
    name: service.name,
    serviceType: service.type,
    priceVnd: service.priceVnd?.toString(),
    durationDays: service.durationDays,
    priceNote: service.priceNote,
    active: service.isActive,
  };
}
