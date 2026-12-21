# Weekly performance

Open **Weekly performance** in the signed-in dashboard. The default view compares the last complete Monday–Sunday week with its predecessor. Choose **This week** for partial results. Weeks start at local midnight in BOOKING_TIME_ZONE (UTC by default). Download CSV exports both columns with the time zone, generation time and partial-week indicator. Reports are computed on demand and contain no customer identifiers.

- Missed calls include unanswered, failed, busy, canceled and forwarded missed calls. Unique callers count each calling number once per organisation per week.
- A recovered lead is a unique missed caller with a non-command inbound SMS after a missed-call response was submitted that week. This estimates recovery by sequence and phone number. It cannot establish why someone replied.
- Recovery rate divides recovered leads by unique missed callers. Booking conversion divides recovered leads with a subsequent confirmed booking created that week by recovered leads. Replies and bookings crossing into the following week do not count toward the earlier week's conversion.
- All confirmed bookings includes other sources. Rescheduling preserves creation time. Cancellation removes the booking even when viewing an earlier week.
- Delivery rate divides delivered receipts by all live SMS submitted in the week, including those still awaiting final receipts. It excludes simulated messages and failures before provider acceptance. Receipts can update earlier weeks. Simulation activity can contribute to the lead and booking counts.
- Empty denominators display a dash and export as blank. Rates are percentages rounded to one decimal place.

The authenticated dashboard proxy supplies the organisation for GET /api/dashboard/reports/weekly/{offset}. Offset 0 is the current week and 1–52 select past weeks. The response includes the preceding week for comparison. No report is sent externally.
