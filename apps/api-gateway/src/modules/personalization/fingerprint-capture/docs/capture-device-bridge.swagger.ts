import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  DeviceAttemptAcceptedResponseDto,
  ListCaptureDevicesResponseDto,
  PullDeviceMessagesResponseDto,
} from '../dto/capture-device-bridge.dto';

const USB_NOTE =
  'Requires `fingerprint.capture`. For a device that the staff browser connects over USB, when MQTT is down (docs/api/personalization/fingerprint-capture-usb.md). The device code comes only from the path.';

function common(badRequest: string) {
  return [
    ApiBearerAuth(),
    ApiParam({
      name: 'deviceCode',
      description: 'Registered capture device code, ^[A-Za-z0-9_-]{1,80}$',
      example: 'esp32-fp-01',
    }),
    ApiBadRequestResponse({ description: badRequest }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse(),
    ApiNotFoundResponse({
      description: 'Message carries the reason: CAPTURE_DEVICE_NOT_REGISTERED',
    }),
    ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' }),
    ApiServiceUnavailableResponse(),
  ];
}

export function ApiDeviceHelloDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Pass on the hello of a device',
      description: `${USB_NOTE} Same as MQTT topic memora/capture/{deviceCode}/hello. Marks the device ONLINE over USB. Only firmwareVersion is read from the body, optional; an invalid value is ignored. When the device has an open session its start command is queued again on /messages.`,
    }),
    ApiBody({
      required: false,
      schema: {
        type: 'object',
        properties: {
          firmwareVersion: {
            type: 'string',
            example: '1.0.0',
            description:
              'Printable ASCII, 1..40 chars (same rule as attempts), else ignored',
          },
        },
      },
    }),
    ...common('Reason INVALID_DEVICE_CODE'),
    ApiNoContentResponse({ description: 'Handled' }),
  );
}

export function ApiRecordDeviceAttemptDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Pass on a print that a device has read',
      description: `${USB_NOTE} Body is the exact MQTT attempts payload, at most 300 KB. The result (and end, when the session ended) for the device is queued on /messages in that order, not returned here. Re-sending the same nonce is safe: the stored result is queued again.`,
    }),
    ApiConsumes('application/json'),
    ApiBody({
      schema: {
        type: 'object',
        example: {
          sessionId: '9bf6c1d2-3e4f-4a5b-8c6d-7e8f9a0ba864',
          nonce: 'a3f9c1d27b6e40f58c1d92e7',
          qualityScore: 187,
          imageBase64: '<base64 BMP>',
          firmwareVersion: '1.0.2',
        },
      },
    }),
    ...common(
      'Reason INVALID_DEVICE_CODE, or CAPTURE_ATTEMPT_UNPARSEABLE (no valid sessionId/nonce, broken JSON, over 256 KB)',
    ),
    ApiPayloadTooLargeResponse({
      description: 'Body over 300 KB, message CAPTURE_ATTEMPT_TOO_LARGE',
    }),
    ApiSuccessResponse({
      type: DeviceAttemptAcceptedResponseDto,
      status: 202,
      description: 'Accepted; the answer for the device is on /messages',
    }),
  );
}

export function ApiListCaptureDevicesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'The capture devices, whether they are there and in use',
      description:
        'Requires `fingerprint.capture`. Every device of the settings, in that order, also one that was never seen. `openSession` is the one that makes a new session 409 `SESSION_ALREADY_OPEN`. A session on an OFFLINE device is allowed: it gets the start command after its next hello. Ask again every 5 to 10 s on the picker screen.',
    }),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse(),
    ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' }),
    ApiServiceUnavailableResponse(),
    ApiSuccessResponse({
      type: ListCaptureDevicesResponseDto,
      description: 'Registered devices',
    }),
  );
}

export function ApiPullDeviceMessagesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Wait for messages to a device',
      description: `${USB_NOTE} Same as subscribing to commands and results. Returns at most 50 messages with seq > after, ascending, or waits up to \`wait\` seconds and returns an empty list. after=-1 starts at the current cursor. Delivery is at-least-once.`,
    }),
    ...common(
      'Validation failed (after >= -1, wait 0..25), or reason INVALID_DEVICE_CODE',
    ),
    ApiSuccessResponse({
      type: PullDeviceMessagesResponseDto,
      description: 'New messages, or an empty list when the wait ended',
    }),
  );
}
