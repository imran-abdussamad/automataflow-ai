import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { assertStagingSimulationConfig, stagingSimulationEnabled } from './staging-simulation';
import { randomUUID, createHash } from 'node:crypto';

export class CalendarOutcomeUnknown extends ServiceUnavailableException {}

export function bookingEventId(bookingId: string): string {
  return createHash('sha256').update('automataflow-booking:' + bookingId).digest('hex');
}

export interface CalendarEventInput {
  bookingId?: string;
  summary: string;
  description: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
}

export interface EventChange {
  bookingId: string;
  eventId: string;
  changeId: string;
  startsAt: string;
  endsAt: string;
  target: { startsAt: string; endsAt: string; timeZone: string } | null;
}

interface CalendarEntry {
  id?: string;
  status?: string;
  etag?: string;
  transparency?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
}

interface GoogleTokenResponse {
  access_token: string;
  expires_in: number;
}

interface GoogleFreeBusyResponse {
  calendars?: Record<string, { errors?: unknown[]; busy?: Array<{ start: string; end: string }> }>;
}

interface GoogleEventResponse {
  id?: string;
}

@Injectable()
export class CalendarProviderService {
  private cachedAccessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  get mode(): 'mock' | 'google' {
    assertStagingSimulationConfig();
    const mode = process.env.CALENDAR_PROVIDER_MODE ?? 'mock';
    if (mode === 'google') return mode;
    if (mode !== 'mock' || (process.env.NODE_ENV === 'production' && !stagingSimulationEnabled())) {
      throw new ServiceUnavailableException('A live Google Calendar is required outside production simulation');
    }
    return 'mock';
  }

  async isAvailable(startsAt: string, endsAt: string): Promise<boolean> {
    const results = await this.areAvailable([{ startsAt, endsAt }]);
    return results[0] ?? false;
  }

  async areAvailable(
    slots: Array<{ startsAt: string; endsAt: string }>,
  ): Promise<boolean[]> {
    if (slots.length === 0) return [];
    if (this.mode === 'mock') return slots.map(() => true);

    const calendarId = this.requiredEnv('GOOGLE_CALENDAR_ID');
    const accessToken = await this.getAccessToken();
    const minStart = Math.min(...slots.map((slot) => new Date(slot.startsAt).getTime()));
    const maxEnd = Math.max(...slots.map((slot) => new Date(slot.endsAt).getTime()));
    const response = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin: new Date(minStart).toISOString(),
        timeMax: new Date(maxEnd).toISOString(),
        items: [{ id: calendarId }],
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      throw new ServiceUnavailableException('Google Calendar availability check failed with HTTP ' + response.status);
    }

    const data = await response.json() as GoogleFreeBusyResponse;
    const calendar = data.calendars?.[calendarId];
    if (!calendar) {
      throw new ServiceUnavailableException('Google Calendar did not return availability for the configured calendar');
    }
    if ((calendar.errors !== undefined && (!Array.isArray(calendar.errors) || calendar.errors.length > 0)) ||
        !Array.isArray(calendar.busy) || calendar.busy.some(interval =>
          typeof interval?.start !== 'string' || typeof interval?.end !== 'string' ||
          !(Date.parse(interval.start) < Date.parse(interval.end)))) {
      throw new ServiceUnavailableException('Google Calendar returned incomplete availability');
    }
    const busy = calendar.busy;

    return slots.map((slot) => {
      const requestedStart = new Date(slot.startsAt).getTime();
      const requestedEnd = new Date(slot.endsAt).getTime();
      return !busy.some((interval) =>
        new Date(interval.start).getTime() < requestedEnd &&
        new Date(interval.end).getTime() > requestedStart,
      );
    });
  }

  async createEvent(input: CalendarEventInput): Promise<string> {
    if (this.mode === 'mock') return 'mock-calendar-event-' + (input.bookingId ? bookingEventId(input.bookingId) : randomUUID());
    if (!input.bookingId) throw new ServiceUnavailableException('Booking ID required for Google event creation');
    const id = bookingEventId(input.bookingId);
    const calendarId = this.requiredEnv('GOOGLE_CALENDAR_ID');
    const accessToken = await this.getAccessToken();
    const base = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendarId) + '/events';
    const headers = { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' };
    try {
      const response = await fetch(base + '?sendUpdates=none', {
        method: 'POST', headers,
        body: JSON.stringify({
          id, summary: input.summary, description: input.description,
          start: { dateTime: input.startsAt, timeZone: input.timeZone },
          end: { dateTime: input.endsAt, timeZone: input.timeZone },
          extendedProperties: { private: { automataflowBookingId: input.bookingId } },
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok && (await response.json() as GoogleEventResponse).id === id) return id;
    } catch {
      // The provider may have committed before the response was lost.
    }
    try {
      const response = await fetch(base + '/' + id, { headers, signal: AbortSignal.timeout(12000) });
      if (response.ok) {
        const event = await response.json() as {
          id?: string; status?: string; start?: { dateTime?: string }; end?: { dateTime?: string };
          extendedProperties?: { private?: { automataflowBookingId?: string } };
        };
        if (event.id === id && event.status !== 'cancelled' &&
            event.extendedProperties?.private?.automataflowBookingId === input.bookingId &&
            Date.parse(event.start?.dateTime ?? '') === Date.parse(input.startsAt) &&
            Date.parse(event.end?.dateTime ?? '') === Date.parse(input.endsAt)) return id;
      }
    } catch {
      // Never release a reservation when the remote outcome is unknown.
    }
    throw new CalendarOutcomeUnknown('Calendar event outcome uncertain; reservation retained for reconciliation');
  }

  // Recovery is lookup-only: a missing event is not proof that an earlier insert failed.
  async recoverEvent(bookingId: string, startsAt: string, endsAt: string): Promise<string | null> {
    if (this.mode !== 'google') return null;
    const id = bookingEventId(bookingId);
    const calendarId = this.requiredEnv('GOOGLE_CALENDAR_ID');
    const token = await this.getAccessToken();
    const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/' +
      encodeURIComponent(calendarId) + '/events/' + id, {
      headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000),
    });
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) throw new CalendarOutcomeUnknown('Calendar recovery lookup failed');
    const event = await response.json() as {
      id?: string; status?: string; start?: { dateTime?: string }; end?: { dateTime?: string };
      extendedProperties?: { private?: { automataflowBookingId?: string } };
    };
    if (event.id !== id || event.status === 'cancelled' ||
        event.extendedProperties?.private?.automataflowBookingId !== bookingId ||
        Date.parse(event.start?.dateTime ?? '') !== Date.parse(startsAt) ||
        Date.parse(event.end?.dateTime ?? '') !== Date.parse(endsAt)) return null;
    return id;
  }

  async changeEvent(change: EventChange): Promise<'applied' | 'busy'> {
    const { bookingId, eventId, target, changeId } = change;
    if (this.mode === 'mock') {
      if (!eventId.startsWith('mock-calendar-event-')) throw new CalendarOutcomeUnknown('Provider mismatch');
      return 'applied';
    }
    if (eventId !== bookingEventId(bookingId)) throw new CalendarOutcomeUnknown('Unexpected calendar event');
    const base = 'https://www.googleapis.com/calendar/v3/calendars/' +
      encodeURIComponent(this.requiredEnv('GOOGLE_CALENDAR_ID')) + '/events';
    const url = base + '/' + eventId;
    const headers = { Authorization: 'Bearer ' + await this.getAccessToken() };
    const read = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
    if (!read.ok) throw new CalendarOutcomeUnknown('Calendar event unavailable');
    const current = await read.json() as CalendarEntry;
    if (current.id !== eventId) throw new CalendarOutcomeUnknown('Calendar event mismatch');
    if (!target && current.status === 'cancelled') return 'applied';
    const matches = (event: CalendarEntry, slot: { startsAt: string; endsAt: string }) =>
      event.id === eventId && event.status === 'confirmed' &&
      event.extendedProperties?.private?.automataflowBookingId === bookingId &&
      Date.parse(event.start?.dateTime ?? '') === Date.parse(slot.startsAt) &&
      Date.parse(event.end?.dateTime ?? '') === Date.parse(slot.endsAt);
    const applied = (event: CalendarEntry) => target && matches(event, target) &&
      event.extendedProperties?.private?.automataflowChangeId === changeId;
    if (applied(current)) return 'applied';
    if (!current.etag || !matches(current, change)) throw new CalendarOutcomeUnknown('Calendar event changed externally');

    if (target) {
      if (Date.parse(target.startsAt) <= Date.now()) throw new CalendarOutcomeUnknown('Target time elapsed');
      // Free/busy cannot distinguish this appointment from a competing overlapping event.
      const query = new URLSearchParams({ timeMin: target.startsAt, timeMax: target.endsAt, singleEvents: 'true' });
      const response = await fetch(base + '?' + query, { headers, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new CalendarOutcomeUnknown('Calendar availability unavailable');
      const page = await response.json() as { items?: CalendarEntry[]; nextPageToken?: string };
      if (!Array.isArray(page.items) || page.nextPageToken) throw new CalendarOutcomeUnknown('Incomplete calendar results');
      if (page.items.some(e => e.id !== eventId && e.status !== 'cancelled' && e.transparency !== 'transparent')) return 'busy';
    }

    const result = await fetch(url + '?sendUpdates=none', {
      method: target ? 'PATCH' : 'DELETE',
      headers: { ...headers, 'If-Match': current.etag, 'Content-Type': 'application/json' },
      body: target ? JSON.stringify({
        start: { dateTime: target.startsAt, timeZone: target.timeZone },
        end: { dateTime: target.endsAt, timeZone: target.timeZone },
        extendedProperties: { private: { ...current.extendedProperties?.private, automataflowChangeId: changeId } },
      }) : undefined,
      signal: AbortSignal.timeout(12000),
    });
    if (!result.ok || (target && !applied(await result.json() as CalendarEntry))) {
      throw new CalendarOutcomeUnknown('Calendar change requires reconciliation');
    }
    return 'applied';
  }

  async deleteEvent(eventId: string): Promise<void> {
    if (this.mode === 'mock') return;
    const calendarId = this.requiredEnv('GOOGLE_CALENDAR_ID');
    const accessToken = await this.getAccessToken();
    const url = 'https://www.googleapis.com/calendar/v3/calendars/' +
      encodeURIComponent(calendarId) + '/events/' + encodeURIComponent(eventId);
    const response = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + accessToken },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok && response.status !== 404 && response.status !== 410) {
      throw new ServiceUnavailableException('Google Calendar event cleanup failed with HTTP ' + response.status);
    }
  }

  async verifyAccess() {
    if (this.mode!=='google') throw new Error('Google Calendar is not configured');
    const id=this.requiredEnv('GOOGLE_CALENDAR_ID');
    const r=await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList/'+encodeURIComponent(id),{
      headers:{Authorization:'Bearer '+await this.getAccessToken()},redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok) throw new Error('Calendar access unavailable');
    const calendar=await r.json() as {accessRole?:string;id?:string};
    if(!['owner','writer'].includes(calendar.accessRole || '') || (id!=='primary' && calendar.id!==id)) {
      throw new Error('Calendar write role required');
    }
    const now=Date.now();
    await this.isAvailable(new Date(now+3600000).toISOString(),new Date(now+5400000).toISOString());
  }

  private requiredEnv(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) throw new ServiceUnavailableException(name + ' is required when CALENDAR_PROVIDER_MODE=google');
    return value;
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedAccessToken && Date.now() < this.accessTokenExpiresAt - 60000) {
      return this.cachedAccessToken;
    }

    const body = new URLSearchParams({
      client_id: this.requiredEnv('GOOGLE_CLIENT_ID'),
      client_secret: this.requiredEnv('GOOGLE_CLIENT_SECRET'),
      refresh_token: this.requiredEnv('GOOGLE_REFRESH_TOKEN'),
      grant_type: 'refresh_token',
    });

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      throw new ServiceUnavailableException('Google OAuth token refresh failed with HTTP ' + response.status);
    }

    const token = await response.json() as GoogleTokenResponse;
    if (!token.access_token || !token.expires_in) {
      throw new ServiceUnavailableException('Google OAuth returned an incomplete access token');
    }

    this.cachedAccessToken = token.access_token;
    this.accessTokenExpiresAt = Date.now() + token.expires_in * 1000;
    return token.access_token;
  }
}
