CREATE TABLE IF NOT EXISTS automataflow_requests (
  id uuid PRIMARY KEY,
  submitted_at timestamptz NOT NULL,
  purpose text NOT NULL,
  details jsonb NOT NULL
);
REVOKE ALL ON automataflow_requests FROM PUBLIC;
