export interface DatabaseMigration {
  version: string;
  statements: string[];
}

export const DATABASE_MIGRATIONS: DatabaseMigration[] = [
  {
    version: '001_phone_persistence',
    statements: [
      `CREATE TABLE IF NOT EXISTS organisations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS phone_routes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        twilio_number TEXT NOT NULL UNIQUE,
        mode TEXT NOT NULL CHECK (mode IN ('dedicated_number', 'existing_number_forward')),
        forward_to TEXT,
        business_number TEXT,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT phone_routes_twilio_number_e164 CHECK (twilio_number ~ '^\\+[1-9][0-9]{7,14}$'),
        CONSTRAINT phone_routes_forward_to_e164 CHECK (forward_to IS NULL OR forward_to ~ '^\\+[1-9][0-9]{7,14}$'),
        CONSTRAINT phone_routes_business_number_e164 CHECK (business_number IS NULL OR business_number ~ '^\\+[1-9][0-9]{7,14}$'),
        CONSTRAINT phone_routes_mode_configuration CHECK (
          (mode = 'dedicated_number' AND forward_to IS NOT NULL AND business_number IS NULL)
          OR
          (mode = 'existing_number_forward' AND business_number IS NOT NULL AND forward_to IS NULL)
        )
      )`,
      `CREATE INDEX IF NOT EXISTS phone_routes_organisation_idx ON phone_routes(organisation_id)`,
      `CREATE TABLE IF NOT EXISTS phone_calls (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        phone_route_id UUID NOT NULL REFERENCES phone_routes(id) ON DELETE RESTRICT,
        call_sid TEXT NOT NULL UNIQUE,
        caller_number TEXT NOT NULL,
        dialed_number TEXT NOT NULL,
        route_mode TEXT NOT NULL CHECK (route_mode IN ('dedicated_number', 'existing_number_forward')),
        status TEXT NOT NULL CHECK (status IN ('ringing', 'completed', 'no-answer', 'busy', 'failed', 'canceled', 'missed', 'unknown')),
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ended_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS phone_calls_organisation_created_idx ON phone_calls(organisation_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS phone_calls_route_status_idx ON phone_calls(phone_route_id, status, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS sms_outbox (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        phone_call_id UUID NOT NULL REFERENCES phone_calls(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL UNIQUE,
        to_number TEXT NOT NULL,
        from_number TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'dead_letter')),
        attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        locked_until TIMESTAMPTZ,
        provider_sid TEXT,
        last_error TEXT,
        sent_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS sms_outbox_pending_idx ON sms_outbox(available_at, created_at) WHERE status IN ('pending', 'failed')`,
      `CREATE INDEX IF NOT EXISTS sms_outbox_expired_lock_idx ON sms_outbox(locked_until) WHERE status = 'processing'`
    ]
  },
  {
    version: '002_sms_conversations',
    statements: [
      `CREATE TABLE IF NOT EXISTS sms_conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        phone_route_id UUID NOT NULL REFERENCES phone_routes(id) ON DELETE RESTRICT,
        customer_number TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'human_handoff', 'closed', 'opted_out')),
        damage_type TEXT,
        urgency TEXT CHECK (urgency IS NULL OR urgency IN ('emergency', 'urgent', 'routine')),
        active_leak BOOLEAN,
        property_address TEXT,
        last_question TEXT NOT NULL DEFAULT 'damage_type' CHECK (last_question IN ('damage_type', 'active_leak', 'urgency', 'property_address', 'none')),
        requires_human BOOLEAN NOT NULL DEFAULT FALSE,
        last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        opted_out_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (organisation_id, customer_number),
        CONSTRAINT sms_conversations_customer_e164 CHECK (customer_number ~ '^\\+[1-9][0-9]{7,14}$')
      )`,
      `CREATE INDEX IF NOT EXISTS sms_conversations_org_status_idx ON sms_conversations(organisation_id, status, last_message_at DESC)`,
      `CREATE TABLE IF NOT EXISTS sms_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        conversation_id UUID NOT NULL REFERENCES sms_conversations(id) ON DELETE CASCADE,
        provider_sid TEXT UNIQUE,
        direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
        body TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('received', 'queued', 'sent', 'failed')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS sms_messages_conversation_created_idx ON sms_messages(conversation_id, created_at)`,
      `ALTER TABLE sms_outbox ALTER COLUMN phone_call_id DROP NOT NULL`,
      `ALTER TABLE sms_outbox ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES sms_conversations(id) ON DELETE CASCADE`,
      `ALTER TABLE sms_outbox ADD COLUMN IF NOT EXISTS sms_message_id UUID REFERENCES sms_messages(id) ON DELETE CASCADE`,
      `CREATE INDEX IF NOT EXISTS sms_outbox_conversation_idx ON sms_outbox(conversation_id, created_at DESC)`
    ]
  }
,
  {
    version: '003_handoff_and_inspection_bookings',
    statements: [
      `ALTER TABLE sms_conversations
       ADD COLUMN IF NOT EXISTS handoff_status TEXT NOT NULL DEFAULT 'pending'`,
      `ALTER TABLE sms_conversations
       ADD CONSTRAINT sms_conversations_handoff_status_check
       CHECK (handoff_status IN ('pending', 'contacted', 'booked', 'dismissed'))`,
      `CREATE INDEX IF NOT EXISTS sms_conversations_handoff_queue_idx
       ON sms_conversations(organisation_id, handoff_status, last_message_at DESC)
       WHERE requires_human = TRUE`,
      `CREATE TABLE IF NOT EXISTS inspection_bookings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organisation_id UUID NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
        conversation_id UUID NOT NULL REFERENCES sms_conversations(id) ON DELETE CASCADE,
        customer_number TEXT NOT NULL,
        property_address TEXT NOT NULL,
        damage_type TEXT NOT NULL,
        urgency TEXT NOT NULL CHECK (urgency IN ('emergency', 'urgent', 'routine')),
        starts_at TIMESTAMPTZ NOT NULL,
        ends_at TIMESTAMPTZ NOT NULL,
        time_zone TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'failed')),
        calendar_event_id TEXT,
        failure_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT inspection_bookings_positive_duration CHECK (ends_at > starts_at)
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS inspection_bookings_active_conversation_idx
       ON inspection_bookings(conversation_id)
       WHERE status IN ('pending', 'confirmed')`,
      `CREATE INDEX IF NOT EXISTS inspection_bookings_org_schedule_idx
       ON inspection_bookings(organisation_id, starts_at, ends_at)
       WHERE status IN ('pending', 'confirmed')`,
      `CREATE UNIQUE INDEX IF NOT EXISTS inspection_bookings_calendar_event_idx
       ON inspection_bookings(calendar_event_id)
       WHERE calendar_event_id IS NOT NULL`
    ]
  }
,
  {
    version: '004_customer_sms_booking_offers',
    statements: [
      `ALTER TABLE sms_conversations
       ADD COLUMN IF NOT EXISTS offered_slots JSONB`,
      `ALTER TABLE sms_conversations
       ADD COLUMN IF NOT EXISTS slot_offer_expires_at TIMESTAMPTZ`
    ]
  },
  {version:'005_sms_delivery_receipts',statements:[
    "CREATE TABLE IF NOT EXISTS sms_delivery_receipts (provider_sid TEXT PRIMARY KEY, status TEXT NOT NULL CHECK(status IN ('queued','sending','sent','delivered','failed','undelivered')), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())"
  ]}, 
  { version: '006_booking_changes', statements: [
    `ALTER TABLE inspection_bookings
      ADD COLUMN revision INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN change_id UUID,
      ADD COLUMN target_start TIMESTAMPTZ,
      ADD COLUMN target_end TIMESTAMPTZ,
      ADD COLUMN target_zone TEXT,
      ADD COLUMN change_attempts INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN retry_at TIMESTAMPTZ,
      ADD CONSTRAINT valid_change_target CHECK (
        (target_start IS NULL AND target_end IS NULL AND target_zone IS NULL) OR
        (change_id IS NOT NULL AND target_start IS NOT NULL AND target_end IS NOT NULL
          AND target_end > target_start AND target_zone IS NOT NULL))`,
    `CREATE INDEX booking_change_queue ON inspection_bookings(retry_at) WHERE change_id IS NOT NULL`,
    `ALTER TABLE sms_outbox ADD COLUMN booking_hold BOOLEAN NOT NULL DEFAULT FALSE`
  ] },
  { version:'007_business_operations', statements:[
    `ALTER TABLE organisations ADD COLUMN settings jsonb NOT NULL DEFAULT '{}'::jsonb,
      ADD COLUMN config_version integer NOT NULL DEFAULT 0`,
    `CREATE TABLE business_mail (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      purpose text NOT NULL CHECK(purpose IN ('weekly','alert')), period text NOT NULL,
      payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      attempts integer NOT NULL DEFAULT 0, next_at timestamptz DEFAULT now(), accepted_at timestamptz,
      UNIQUE(organisation_id,purpose,period))`,
    `CREATE INDEX business_mail_due ON business_mail(next_at) WHERE next_at IS NOT NULL`,
    `CREATE TABLE business_billing (
      organisation_id uuid PRIMARY KEY REFERENCES organisations(id) ON DELETE CASCADE,
      request_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), started_at timestamptz NOT NULL DEFAULT now(),
      session_id text UNIQUE, customer_id text UNIQUE, subscription_id text UNIQUE,
      status text NOT NULL DEFAULT 'starting', checked_at timestamptz)`,
    `CREATE INDEX IF NOT EXISTS sms_outbox_report ON sms_outbox(organisation_id,sent_at) WHERE status='sent'`,
    `CREATE INDEX IF NOT EXISTS booking_org_created ON inspection_bookings(organisation_id,created_at)`
  ] }
];
