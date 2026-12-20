// Both dashboard views join the outbox as o and the latest signed receipt as d.
export const smsActivityState = `CASE
  WHEN o.booking_hold THEN 'held'
  WHEN o.status='dead_letter' AND (o.last_error IN ('Customer replied','Operator stopped','Job completed',
    'Customer opted out','Cancelled because the customer opted out') OR o.last_error LIKE 'Superseded%') THEN 'stopped'
  WHEN o.status='dead_letter' THEN 'review'
  WHEN o.status='failed' THEN 'retrying'
  WHEN o.status='processing' THEN 'processing'
  WHEN o.status='pending' THEN CASE WHEN o.available_at>now() THEN 'scheduled' ELSE 'queued' END
  WHEN o.provider_sid LIKE 'MOCK-%' THEN 'simulated'
  ELSE coalesce(d.status,'accepted') END`;
