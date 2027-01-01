# Capture device picker (PERSO-047)

The staff tablet lists the fingerprint capture devices before creating a capture session. For each device it shows whether the device is online or offline, over MQTT or USB, and whether it is free or busy with a session.

Source spec: `memora-firmware/esp32-fingerprint-capture/DEVICE-PRESENCE-API.md`. Related contracts: [MQTT](fingerprint-capture-mqtt.md) (topic `status`, section 2.1) and [USB](fingerprint-capture-usb.md).

## 1. `GET /api/v1/fingerprint/capture-devices`

| Item | Value |
| --- | --- |
| Authentication | Staff Bearer JWT with permission `fingerprint.capture`, the same as the USB bridge. |
| gRPC | `PrintCaptureService.ListPrintDevices` (Commerce) |
| Rate limit | The Gateway default. Polling every 5–10 s on the picker screen is enough. |
| Success | `200`, Gateway envelope `{ statusCode, message, data }`. |

`data`:

```json
{
  "devices": [
    {
      "deviceCode": "esp32-store-01",
      "label": "Quầy 1",
      "presence": "ONLINE",
      "transport": "MQTT",
      "firmwareVersion": "1.0.0",
      "lastSeenAt": "2026-12-02T03:10:05.000Z",
      "offlineSince": null,
      "openSession": {
        "sessionId": "9bf6…a864",
        "status": "IN_PROGRESS",
        "orderId": "…",
        "expiresAt": "2026-12-02T03:24:00.000Z"
      }
    },
    {
      "deviceCode": "esp32-store-02",
      "label": "esp32-store-02",
      "presence": "OFFLINE",
      "transport": "USB",
      "firmwareVersion": "1.0.0",
      "lastSeenAt": "2026-12-02T02:58:41.000Z",
      "offlineSince": "2026-12-02T02:59:41.000Z",
      "openSession": null
    }
  ],
  "serverTime": "2026-12-02T03:10:09.000Z"
}
```

| Field | Meaning |
| --- | --- |
| `devices` | Every code in `OPERATIONS_CAPTURE_DEVICE_CODES`, in that order, including devices never seen. |
| `label` | From `OPERATIONS_CAPTURE_DEVICE_LABELS` (`code=Label;code=Label`), otherwise the device code. |
| `presence` | `ONLINE`, `OFFLINE` or `UNKNOWN`, computed at read time (section 2). |
| `transport` | `MQTT` or `USB`: the path that makes the device online, otherwise the path of its last signal. `null` when never seen. |
| `firmwareVersion` | Last version reported by `status` (MQTT) or the USB `hello` body: printable ASCII, 1 to 40 characters, the same rule as in `attempts`. Other values are ignored. `null` when unknown. |
| `lastSeenAt` | Last signal of any kind. `null` when never seen. |
| `offlineSince` | Only for `OFFLINE`, otherwise `null`. |
| `openSession` | The open session (`CREATED` or `IN_PROGRESS`, not expired): the one that makes session creation return `409 SESSION_ALREADY_OPEN`. `null` = free. No customer data. |

Errors: `401`, `403` (missing `fingerprint.capture`), `429`, `503` (Commerce or its Redis unavailable).

## 2. Presence rules

The window `USB_ONLINE_WINDOW` is 60 s: longer than the 25 s long-poll wait plus retries.

| Order | Condition | Result |
| --- | --- | --- |
| 1 | Last MQTT `status` is `online:true` | `ONLINE · MQTT` |
| 2 | Last signal came over USB, at most 60 s ago | `ONLINE · USB` |
| 3 | Last MQTT `status` is `online:false`, or the last signal came over USB more than 60 s ago | `OFFLINE` |
| 4 | Anything else | `UNKNOWN` |

- **`UNKNOWN`** covers a device never seen and a device seen only over MQTT without any `status`: old firmware, or a broker ACL without the `status` line.
- **`offlineSince`** is the time of the `online:false` status when that is the newest signal. Otherwise it is the last USB signal plus 60 s.
- **MQTT to USB switch:** the firmware sends `online:false` and restarts in USB mode, so the device shows `OFFLINE` at once. The bridge `hello` then makes it `ONLINE · USB`. The reverse switch works the same way.

## 3. What updates presence

All updates skip unregistered device codes and never log payloads. A failed write is a warning and never breaks capture.

| Signal | Updates |
| --- | --- |
| MQTT `status` | The MQTT state, its time and the firmware version. With `online:true` also the last signal, over MQTT. An empty retained payload clears the MQTT state. |
| MQTT `hello`, `attempts` | The last signal, over MQTT |
| USB `POST …/hello` | The last signal, over USB, and the firmware version from the body |
| USB `POST …/attempts`, `GET …/messages` | The last signal, over USB |

The last signal is written at most once every 15 s per device and Commerce instance, unless the transport changed or a firmware version came with it. It lives in Redis, one entry per device, and ends 30 days after the last signal. When Redis loses it, a device is `UNKNOWN` until it speaks again.

## 4. Unchanged

- Creating a session does **not** block an offline device. The `start` command waits in the message list of the device or the MQTT session and arrives when the device reconnects. The tablet only shows a warning.
- `409 SESSION_ALREADY_OPEN` is unchanged. Call this API to see which session holds the device.

## 5. Tablet hints

- Picker rows, for example `Quầy 1 · Online · MQTT · Rảnh`, `Quầy 2 · Đang quét (hết hạn 10:24)`, `Quầy 3 · Offline 12 phút`.
- Grey out busy devices. Offline devices stay selectable, with a warning.
- On `409 SESSION_ALREADY_OPEN`, reload the list and show "Máy đang được dùng cho phiên khác".

## 6. Open questions

- **Labels from the UI.** If the team wants to name devices in the UI instead of the env variable, the label needs a place in the database.
