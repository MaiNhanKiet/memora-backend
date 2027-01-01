import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPreconditionFailedResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { CustomRingEstimateDto, DesignDto } from '../dto/designs.response.dto';

const NOT_ALLOWED =
  '`DESIGN_NOT_ALLOWED`: something that can never be right, such as an unknown id, a measure outside the limits of the blank or a text that is too long. `details` holds every reason, and nothing is saved.';

function ApiDesignRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({ summary, description }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse({
      description:
        '`DESIGN_CUSTOMER_ONLY`: a staff account and a guest have no designs',
    }),
    ApiServiceUnavailableResponse(),
  );
}

const invalidBody = () =>
  ApiBadRequestResponse({
    description:
      'The body is not valid. `DESIGN_DATA_INVALID`: fields that do not go together; `details` holds every reason. `DESIGN_NOTHING_TO_CHANGE`: the change is empty.',
  });

const notFound = () =>
  ApiNotFoundResponse({
    description: '`DESIGN_NOT_FOUND`: also for a design of somebody else',
  });

export function ApiListDesignsDocs() {
  return applyDecorators(
    ApiDesignRoute(
      'My designs',
      'Newest change first. Each one has its `issues` of this moment.',
    ),
    ApiSuccessResponse({ type: DesignDto, isArray: true, paginated: true }),
    ApiBadRequestResponse({ description: 'A filter is not valid' }),
  );
}

export function ApiCreateDesignDocs() {
  return applyDecorators(
    ApiDesignRoute(
      'Save a new design',
      'A draft. What is still missing or no longer sold does not stop it: it is in `issues`.',
    ),
    ApiSuccessResponse({ type: DesignDto, status: 201 }),
    invalidBody(),
    ApiConflictResponse({
      description: '`DESIGN_LIMIT_REACHED`: at most 100 drafts',
    }),
    ApiPreconditionFailedResponse({
      description: `\`DESIGN_NEEDS_CUSTOM\`: a PRESET with something only a Custom ring may have. Ask first, then send \`designType: "CUSTOM"\`. ${NOT_ALLOWED}`,
    }),
  );
}

export function ApiGetDesignDocs() {
  return applyDecorators(
    ApiDesignRoute('One of my designs', 'With its `issues` of this moment.'),
    ApiSuccessResponse({ type: DesignDto }),
    notFound(),
  );
}

export function ApiUpdateDesignDocs() {
  return applyDecorators(
    ApiDesignRoute(
      'Change a design',
      'Only the fields that are sent change; `stones`, `engravings` and `changes` are replaced as a whole. A Preset in the cart stays there. A Custom ring, also one that was a Preset, leaves the cart; the quote it had can be accepted again until it expires, and then the design becomes that version again. A new name or quantity never does anything else.',
    ),
    ApiSuccessResponse({ type: DesignDto }),
    invalidBody(),
    notFound(),
    ApiConflictResponse({
      description:
        '`DESIGN_CHANGED`: another change was saved first. `DESIGN_ORDERED`: an ordered design never changes.',
    }),
    ApiPreconditionFailedResponse({
      description: `\`DESIGN_NEEDS_CUSTOM\`, as for a new design. \`DESIGN_STAYS_CUSTOM\`: a Custom ring never becomes a Preset. ${NOT_ALLOWED}`,
    }),
  );
}

export function ApiDeleteDesignDocs() {
  return applyDecorators(
    ApiDesignRoute('Delete a draft', 'Nothing is kept.'),
    ApiNoContentResponse(),
    notFound(),
    ApiConflictResponse({
      description:
        '`DESIGN_IN_CART`: take it out of the cart first. `DESIGN_ORDERED`. `DESIGN_HAS_QUOTE_REQUEST`: a design somebody has quoted is kept.',
    }),
  );
}

export function ApiEstimateCustomRingDocs() {
  return applyDecorators(
    ApiDesignRoute(
      'What a Custom ring costs from',
      '"Ước tính từ": the exact price comes after the Jeweler has checked the ring. Nothing is saved. A part without a price is in `missing`, and then there is no total.',
    ),
    ApiSuccessResponse({ type: CustomRingEstimateDto }),
    invalidBody(),
    ApiPreconditionFailedResponse({ description: NOT_ALLOWED }),
    ApiServiceUnavailableResponse({
      description:
        '`SETTINGS_UNAVAILABLE`: the minimum of a blank made by AI could not be read',
    }),
  );
}
