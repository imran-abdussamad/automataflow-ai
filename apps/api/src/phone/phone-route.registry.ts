import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PhoneRoute, PhoneRouteMode } from './phone.types';

interface PhoneRouteRow {
  id: string;
  organisation_id: string;
  twilio_number: string;
  mode: PhoneRouteMode;
  forward_to: string | null;
  business_number: string | null;
  enabled: boolean;

  async findById(id: string, organisationId: string): Promise<PhoneRoute | undefined> {
    const rows = await this.database.query<PhoneRouteRow>(
      \`SELECT id, organisation_id, twilio_number, mode,
              forward_to, business_number, enabled
       FROM phone_routes
       WHERE id = $1 AND organisation_id = $2 AND enabled = TRUE
       LIMIT 1\`,
      [id, organisationId],
    );
    const route = rows[0];
    if (!route) return undefined;
    return {
      id: route.id,
      organisationId: route.organisation_id,
      twilioNumber: route.twilio_number,
      mode: route.mode,
      ...(route.forward_to ? { forwardTo: route.forward_to } : {}),
      ...(route.business_number ? { businessNumber: route.business_number } : {}),
      enabled: route.enabled,
    };
  }

}

@Injectable()
export class PhoneRouteRegistry {
  constructor(private readonly database: DatabaseService) {}

  async findByTwilioNumber(number: string): Promise<PhoneRoute | undefined> {
    const rows = await this.database.query<PhoneRouteRow>(
      `SELECT id, organisation_id, twilio_number, mode,
              forward_to, business_number, enabled
       FROM phone_routes
       WHERE twilio_number = $1 AND enabled = TRUE
       LIMIT 1`,
      [number],
    );

    const route = rows[0];
    if (!route) return undefined;

    return {
      id: route.id,
      organisationId: route.organisation_id,
      twilioNumber: route.twilio_number,
      mode: route.mode,
      ...(route.forward_to ? { forwardTo: route.forward_to } : {}),
      ...(route.business_number ? { businessNumber: route.business_number } : {}),
      enabled: route.enabled,
    };
  }
}
