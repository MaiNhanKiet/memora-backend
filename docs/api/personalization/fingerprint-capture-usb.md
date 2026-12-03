# Fingerprint capture over USB (PERSO-044..046)

The USB path is the fallback for when MQTT fails: the broker is down, the `mqtt.memora.style` tunnel is broken, or the Wi-Fi at the device is down. The device (ESP32-S3 + AS608) is connected to the staff browser over USB serial. The browser forwards its frames to the API Gateway over HTTP. No MQTT broker is involved.

```text
Device ──USB──► staff browser ──HTTP──► api-gateway ──gRPC──► operations-service ──► PostgreSQL
                (bridge page)  ◄──HTTP long-poll── api-gateway ◄──gRPC── outbox table
```

The base contract is [fingerprint-capture-mqtt.md](fingerprint-capture-mqtt.md). The payloads are the same, word for word, and the firmware sends the same JSON.

## 1. Rules

- **Operations runs the same logic for both paths.**
  - Both the MQTT listener and the USB routes call the same inbound service (`CaptureDeviceInbound`), so they cannot drift apart.
  - The checks are the same on both paths: allowed devices, payload parser, nonce replay, image checks, session state.
- **The device code comes only from the URL path.** A `deviceCode` or `d` field in the body is ignored, the same as MQTT trusts only the topic.
- **Device-bound messages are queued durably.**
  - Every message for the device is written to the outbox table `personalization.capture_device_messages`, in addition to the MQTT publish. This covers `start`, `next` and `end` commands, and attempt results.
  - Delivery is at-least-once, like MQTT QoS 1 with `clean session = false`.
  - The firmware already ignores repeated messages (same `sessionId`/`nonce`) and messages for another session.
- **The outbox works without MQTT.**
  - With `OPERATIONS_MQTT_*` empty, or with the broker down, the outbox still receives every message.
  - An MQTT publish that does not answer within 2 s no longer blocks staff actions.
- **Staff actions are unchanged.** The tablet keeps using PERSO-005..008, 026..029 and 043.
- **Logs never contain payloads, images, base64 or tokens.**

## 2. Common to all routes

| Item | Value |
| --- | --- |
| Prefix | `/api/v1/fingerprint/capture-devices/{deviceCode}` |
| Authentication | Staff Bearer JWT with permission `SOURCE_CAPTURE`. The actor is filled by the Gateway. |
| `deviceCode` | Must match `^[A-Za-z0-9_-]{1,80}$`, otherwise `400 INVALID_DEVICE_CODE`. |
| Unregistered device | `404`, `message: "CAPTURE_DEVICE_NOT_REGISTERED"`. The device is not in `OPERATIONS_CAPTURE_DEVICE_CODES`. |
| Rate limit | `hello` and `attempts`: 30 per minute per client IP and route. `messages`: the Gateway default. Over the limit: `429`. |
| Success envelope | `200` and `202` responses use the Gateway envelope `{ statusCode, message, data }`. Read the body below from `data`. `204` has no body. |
| Errors | The Gateway error envelope `{ statusCode, code, message, path, timestamp }`. The reason code is in `message`. |

## 3. `POST …/hello` (PERSO-044)

This is the same as a publish to `memora/capture/{deviceCode}/hello`.

- **Body:** the device `hello` payload, for example `{"firmwareVersion":"1.0.2"}`. Only `firmwareVersion` is read. It is optional; a value that is not printable ASCII of 1 to 40 characters (the same rule as in `attempts`) is ignored.
- **Effect:**
  - If the device has an open session, its `start` command is queued again with the correct `expiresAt`.
  - The device shows `ONLINE · USB` in the picker (PERSO-047), with its firmware version.
- **Response:** `204 No Content`.

## 4. `POST …/attempts` (PERSO-045)

This is the same as a publish to `memora/capture/{deviceCode}/attempts`.

- **Body:** the exact attempts payload of the MQTT contract, section 4.2.
  - The Gateway reads it as raw bytes, with its own **300 KB** limit. The global JSON limit stays at 100 KB.
  - Send `Content-Type: application/json`.
- **Responses:**

  | Case | Status | Body or `message` | Queued for the device |
  | --- | --- | --- | --- |
  | Accepted | `202` | `data: { "accepted": true }` | `result`, then `end` if the session ended |
  | Field values invalid, but `sessionId` and `nonce` valid | `202` | `data: { "accepted": true }` | result `{ ok: false, error: "INVALID_MESSAGE" }` |
  | No valid `sessionId`/`nonce`, broken JSON, or over 256 KB | `400` | `CAPTURE_ATTEMPT_UNPARSEABLE` | nothing (MQTT drops these too) |
  | Body over 300 KB | `413` | `CAPTURE_ATTEMPT_TOO_LARGE` | nothing |

- **Where the result goes:** the result for the device is **not** in the response. It goes through `/messages`, so the order `result` → `end` and nonce replay work exactly as over MQTT.
- **Re-sending the same `nonce`** is safe. No new attempt is created; the stored result is queued again.

## 5. `GET …/messages?after=<seq>&wait=<seconds>` (PERSO-046)

This is the same as subscribing to `commands` and `results`. It is an HTTP long-poll, which works through Cloudflare and with several Gateway instances.

### Query

| Parameter | Values | Meaning |
| --- | --- | --- |
| `after` | integer ≥ -1, default `-1` | Last `seq` received. `-1` means "start at the current cursor": old messages are not returned. |
| `wait` | 0..25, default `25` | Seconds to hold the request when nothing is new. It returns as soon as a message arrives. |

### Response `200`

The body below is the value of `data`:

```json
{
  "messages": [
    { "seq": 1042, "t": "commands",
      "p": { "type": "start", "sessionId": "9bf6…a864", "expiresAt": "2026-11-15T07:57:14.000Z", "maxAttempts": 3 },
      "createdAt": "2026-11-15T07:42:14.120Z" },
    { "seq": 1043, "t": "results",
      "p": { "sessionId": "9bf6…a864", "nonce": "a3f9…", "ok": true, "attemptNo": 1,
             "result": "PENDING_REVIEW", "suggestion": "PASS", "remainingAttempts": 2, "sessionStatus": "IN_PROGRESS" },
      "createdAt": "2026-11-15T07:43:02.511Z" }
  ],
  "nextAfter": 1043,
  "serverTime": "2026-11-15T07:43:05.000Z"
}
```

- **`t` and `p`:** `t` is the MQTT topic name, `commands` or `results`. `p` is the exact MQTT payload.
- **Writing to the device:** the bridge writes `@MEMORA {"t":t,"d":deviceCode,"p":p}` to USB, one line per message, in `seq` order.
- **Order and count:** at most 50 messages per response, in ascending `seq` order. If 50 messages came back, call again right away.
- **Nothing new:** if `wait` ends with no new message, the response is `messages: []` and `nextAfter` is the cursor that was used.
- **`serverTime`:** the server clock. The bridge passes it to the device in `ping`, so `expiresAt` counts down correctly without NTP.

### Other errors

| Status | `message` | Cause |
| --- | --- | --- |
| `400` | `Validation failed` | `after < -1`, or `wait` outside 0..25. |
| `429` | `TOO_MANY_WAITING_PULLS` | More than 3 requests are already waiting for the same device on one Operations instance. |

## 6. Bridge page behaviour (for the firmware and web team)

1. **Keep a cursor per device.** Store `nextAfter` in `localStorage`, keyed by `deviceCode`.
2. **First connection** (no stored cursor):
   1. Call `GET …/messages?after=-1&wait=0` to get the current cursor.
   2. Then `POST …/hello`. If a session is open, its `start` arrives on the next pull.
3. **Reload or re-plug:** continue from the stored cursor. Messages queued while the cable was out still arrive, for example the `end` sent when the staff closed the session. This is the same as MQTT with `clean = false`.
4. **Forward device frames:**
   - `hello` → `POST …/hello`.
   - `attempts` → `POST …/attempts`. Forward `p` unchanged as the body.
5. **Pull loop:** call `GET …/messages?after=<cursor>` repeatedly. Write each message to USB, then save `nextAfter`.
   - After `401`, refresh the token.
   - After `5xx`, `429` or a network error, wait 2–5 s and retry.
6. **Device retries:** the device re-sends the same nonce when it gets no result (after 10 s, then 15 s). That is safe, as described in section 4.

## 7. Operations side

| Part | Place |
| --- | --- |
| Shared inbound service | `fingerprint-capture/application/capture-device-inbound.ts`, also used by `CaptureMqttListener` |
| Payload parser (shared with MQTT) | `application/device-attempt-payload.ts` |
| Outbox port and Prisma adapter | `application/capture-device-outbox.ts`, `infrastructure/prisma-capture-device-outbox.ts` |
| Device channels | `CompositeCaptureDeviceGateway` = MQTT + `OutboxCaptureDeviceGateway` |
| gRPC | `FingerprintCaptureService.DeviceHello`, `RecordDeviceAttempt`, `PullDeviceMessages` |
| Migration | `20261202090000_capture_device_messages` |

Behaviour details:

- **Composite gateway:**
  - Each channel gets at most 2 s.
  - A call fails only when both channels fail.
  - Callers log such a failure and continue, as before.
- **Outbox ordering:** inserts for one device take the advisory lock `capture-device:{deviceCode}`. For one device, `seq` order is therefore the commit order, so a reader can never skip a row.
- **Long-poll:** reads the outbox every 500 ms until `wait` ends.
- **Cleanup:** after an insert, at most once every 10 minutes, rows older than `max(2 × OPERATIONS_CAPTURE_SESSION_TTL_SECONDS, 24 h)` are deleted. That is always longer than an open session lives.
- **Presence (PERSO-047):**
  - `hello`, `attempts` and `messages` update `last_seen_at` with `last_transport = USB` in `personalization.capture_device_presence`.
  - The device counts as `ONLINE · USB` for 60 s after the last request, which covers the 25 s long-poll plus retries.
  - `last_seen_at` is written at most once every 15 s per device and Operations instance, unless the transport changed or `hello` carries a firmware version.
  - A failed presence write is logged as a warning and never fails the request.
  - The bridge page should stop the long-poll as soon as Web Serial reports `disconnect`, so the device turns `OFFLINE` after 60 s instead of staying online while the tab is open.

## 8. Open questions

- **Per-store bridge limit.** Should a staff member or store be limited to bridging certain devices only? Today `OPERATIONS_CAPTURE_DEVICE_CODES` is one global list, the same as the MQTT ACL.
- **Separate hostname.** The API should use a different hostname or tunnel from `mqtt.memora.style`, so that a broken MQTT tunnel does not also take down the API. This is a deployment setting, not code.
