# Changing a roof inspection

Use the dashboard bearer token and the organisation UUID. These endpoints are under `/api/v1/dashboard`. The API supports confirmed, future inspections with a linked calendar event. Keep the same provider and calendar configured throughout recovery.

1. Read `GET /bookings/{bookingId}?organisationId={org}`. Use the returned integer `revision` to prevent stale edits.
2. Send `POST /bookings/{bookingId}/reschedule` with JSON fields `organisationId`, `revision`, `startsAt`, `endsAt` and `timeZone`. Supply ISO timestamps with offsets and an IANA zone. Duration must be 15–180 minutes. For `POST /bookings/{bookingId}/cancel`, send only `organisationId` and `revision`.
3. Check the response status. Only `rescheduled` and `cancelled` confirm success. For `busy`, select another time. For HTTP 409, `refresh`, a lost response, or `pending`, read the booking again before acting.

While unresolved, both slots are reserved and booking messages are held. On success, superseded messages are retired and the updated notice is queued when the route is enabled and the customer has not opted out. A queued notice does not prove delivery. Enable APPOINTMENT_REMINDERS_ENABLED for scheduled reminders.

## Recovery

The API polls every 30 seconds with increasing retry delays. After five unsuccessful attempts the change enters review. List up to 100 unresolved changes with `GET /booking-changes?organisationId={org}`. A null target means cancellation. Compare the original and proposed times with the linked calendar event and check provider access. A missing event alone does not confirm deletion.

After resolving the cause, send `POST /bookings/{bookingId}/retry` with `organisationId` and the exact `changeId` from review. This repeats the same intent once. If ownership or timing still differs, keep the booking in review. Do not manually resend superseded outbox messages.

Google availability and event updates are separate requests. Another calendar writer can insert a competing event between them. Coordinate external bookings on the shared calendar.
