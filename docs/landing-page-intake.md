# Early access operations

Use the AutomataFlow Vercel project's private store named `automataflow-early-access`. In Storage, open the store's browser and inspect `requests/YYYY-MM-DD` for new records. The date is UTC. Each JSON record includes the submitted email, request type and consent. Keep access limited to people handling enquiries. Review daily and remove records once no longer needed for follow-up. A completed form is a request only. Confirm availability by email before reserving a time.

## Configuration

- The connected private store supplies `BLOB_READ_WRITE_TOKEN`. Never expose it to a browser. For PostgreSQL, apply `apps/web/db/early-access.sql`, grant only required table permissions and set `DEMO_DATABASE_URL` to a TLS connection string. PostgreSQL then becomes the first destination with private Blob as fallback. Check both during outages.
- For owner notifications use `RESEND_API_KEY`, `DEMO_NOTIFY_FROM` (verified sender) and `DEMO_NOTIFY_TO` (internal recipient). Notifications are best effort. Failed deliveries log the request ID. Alternatively set `N8N_DEMO_WEBHOOK_URL` and `N8N_DEMO_WEBHOOK_SECRET` for the existing workflow. Only use an endpoint that acknowledges durable capture and treats consent as email only.
- `DEMO_BOOKING_URL` accepts an HTTPS scheduler URL. Until connected, dates are preferences.
- Use `SUPPORT_EMAIL` and `PUBLIC_FOUNDER_NAME` only with permission. Set `APPROVED_CUSTOMER_QUOTE` and `APPROVED_CUSTOMER_ATTRIBUTION` together for a verified, approved testimonial.
- Leave `DEMO_SMS_ENABLED` off until the dedicated test number has verified routing, opt-in records, STOP and HELP handling, and the provider setup has been tested. Then set `DEMO_SMS_NUMBER` in international format and `DEMO_SMS_ENABLED=true`. The browser checkbox alone does not record SMS consent at the provider.
- Redeploy after changing configuration. Verify both themes and phone widths. Check that a valid fictional test reaches private storage and remove the test entry. A consent-free submission must fail. Confirm missing destinations do not show a success state.
