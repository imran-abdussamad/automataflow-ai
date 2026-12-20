# Customer messaging

Open **Follow-ups & SMS delivery** in the operator dashboard. Customers are listed most recent first, including conversations that have left the handoff queue. Check the phone number and address before selecting a customer.

- **Follow up on quote** schedules one message each on days 1, 3, 7 and 14 after submission. Use the same quote reference when retrying an uncertain submission. Only one sequence can be active per customer.
- **Stop follow-ups** cancels pending quote reminders. A new customer reply also stops them. A message already being sent cannot be recalled.
- **Request review** requires a job reference, an HTTPS link and confirmation that the job is complete. It cancels pending quote reminders for that customer and queues one immediate review request. Use the same job reference for retries. Reusing a reference does not edit a queued link.
- **SMS activity** shows the most recently created messages first. Refresh to see changes. **Delivery issues** filters to retries, failed or undelivered messages and uncertain outcomes. Check provider records before considering another send.

References are case-insensitive and scoped by customer and message type. The dashboard derives a stable request ID. The original reference text is not stored in the message or sent to the customer.

Scheduling and dispatch of quote and review messages require `CUSTOMER_FOLLOWUPS_ENABLED=true` on the API. Turning it off pauses dispatch. Check queued messages before re-enabling, as past-due items may then send. Opted-out customers are excluded. A disabled or changed sending route can hold queued messages. Simulation uses mock providers only. Never enable live credentials for a simulation.

Provider acceptance and carrier submission are intermediate states. Only a delivered receipt confirms delivery. Simulated messages have no handset delivery receipt.
