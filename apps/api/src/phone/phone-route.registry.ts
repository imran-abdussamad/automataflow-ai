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
  settings?: {schedule?:PhoneRoute['schedule']};
}

@Injectable()
export class PhoneRouteRegistry {
  constructor(private readonly database: DatabaseService) {}

  async findByTwilioNumber(number: string): Promise<PhoneRoute | undefined> {
    const rows = await this.database.query<PhoneRouteRow>(
      `SELECT id, organisation_id, twilio_number, mode,
              forward_to, business_number, enabled, (SELECT settings FROM organisations WHERE id=phone_routes.organisation_id) AS settings
       FROM phone_routes
       WHERE twilio_number = $1 AND enabled = TRUE
       LIMIT 1`,
      [number],
    );
    return this.mapRoute(rows[0]);
  }

  async findById(id: string, organisationId: string): Promise<PhoneRoute | undefined> {
    const rows = await this.database.query<PhoneRouteRow>(
      `SELECT id, organisation_id, twilio_number, mode,
              forward_to, business_number, enabled, (SELECT settings FROM organisations WHERE id=phone_routes.organisation_id) AS settings
       FROM phone_routes
       WHERE id = $1 AND organisation_id = $2 AND enabled = TRUE
       LIMIT 1`,
      [id, organisationId],
    );
    return this.mapRoute(rows[0]);
  }

  private mapRoute(route?: PhoneRouteRow): PhoneRoute | undefined {
    if (!route) return undefined;
    return {
      id: route.id,
      organisationId: route.organisation_id,
      twilioNumber: route.twilio_number,
      mode: route.mode,
      ...(route.forward_to ? { forwardTo: route.forward_to } : {}),
      ...(route.business_number ? { businessNumber: route.business_number } : {}),
      enabled: route.enabled,
      ...(route.settings?.schedule ? {schedule:route.settings.schedule} : {}),
    };
  }
}
