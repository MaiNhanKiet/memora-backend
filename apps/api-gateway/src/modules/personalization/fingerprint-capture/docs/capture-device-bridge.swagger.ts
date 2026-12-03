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
  'USB fallback when MQTT is down: the staff browser bridges the device (docs/api/personalization/fingerprint-capture-usb.md). Requires Bearer auth and permission SOURCE_CAPTURE. The device code comes only from the path.';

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
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiNotFoundResponse({
      description: 'Message carries the reason: CAPTURE_DEVICE_NOT_REGISTERED',
    }),
    ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' }),
    ApiServiceUnavailableResponse({ description: 'Operations is unavailable' }),
  ];
}

export function ApiDeviceHelloDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-044] Forward a device hello (USB bridge)',
      description: `${USB_NOTE} Same as MQTT topic memora/capture/{deviceCode}/hello. Marks the device ONLINE over USB (PERSO-047). Only firmwareVersion is read from the body, optional; an invalid value is ignored. When the device has an open session its start command is queued again on /messages.`,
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
      summary: '[PERSO-045] Forward a device capture attempt (USB bridge)',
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
      summary:
        '[PERSO-047] List capture devices with presence and open session',
      description:
        'Requires Bearer auth and permission SOURCE_CAPTURE. Every device in OPERATIONS_CAPTURE_DEVICE_CODES, in that order, including devices never seen. presence is computed at read time: ONLINE (MQTT status online, or a USB bridge request within 60 s), OFFLINE (with offlineSince), UNKNOWN (never seen, or old firmware without the status topic). openSession is the open session after lazy expiry, the one that makes session creation return 409 SESSION_ALREADY_OPEN; null = free. Creating a session on an OFFLINE device is still allowed. Poll every 5-10 s on the picker screen.',
    }),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({ description: 'Missing SOURCE_CAPTURE' }),
    ApiTooManyRequestsResponse({ description: 'Rate limit exceeded' }),
    ApiServiceUnavailableResponse({ description: 'Operations is unavailable' }),
    ApiSuccessResponse({
      type: ListCaptureDevicesResponseDto,
      description: 'Registered devices',
    }),
  );
}

export function ApiPullDeviceMessagesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[PERSO-046] Long-poll messages for the device (USB bridge)',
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
