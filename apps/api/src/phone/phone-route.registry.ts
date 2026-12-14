import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PhoneRoute } from './phone.types';

const e164Schema = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Phone numbers must use E.164 format');

const phoneRouteSchema = z.object({
  organisationId: z.string().min(1).max(100),
  twilioNumber: e164Schema,
  mode: z.enum(['dedicated_number', 'existing_number_forward']),
  forwardTo: e164Schema.optional(),
  businessNumber: e164Schema.optional(),
  enabled: z.boolean().default(true),
}).strict().superRefine((route, context) => {
  if (route.mode === 'dedicated_number' && !route.forwardTo) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['forwardTo'],
      message: 'Dedicated-number routes require a forwardTo number',
    });
  }

  if (route.mode === 'existing_number_forward' && !route.businessNumber) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['businessNumber'],
      message: 'Existing-number forwarding routes require the original businessNumber',
    });
  }

  if (route.mode === 'existing_number_forward' && route.forwardTo) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['forwardTo'],
      message: 'Existing-number forwarding must be conditional carrier forwarding; do not dial the roofer again',
    });
  }
});

export function parsePhoneRoutes(raw: string): PhoneRoute[] {
  let decoded: unknown;

  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new Error('TWILIO_PHONE_ROUTES_JSON must contain valid JSON');
  }

  const parsed = z.array(phoneRouteSchema).safeParse(decoded);
  if (!parsed.success) {
    throw new Error('Invalid TWILIO_PHONE_ROUTES_JSON: ' + parsed.error.issues.map((issue) => issue.path.join('.') + ' ' + issue.message).join('; '));
  }

  const seenNumbers = new Set<string>();
  for (const route of parsed.data) {
    if (seenNumbers.has(route.twilioNumber)) {
      throw new Error('Each Twilio number can only be assigned to one phone route');
    }
    seenNumbers.add(route.twilioNumber);
  }

  return parsed.data;
}

@Injectable()
export class PhoneRouteRegistry {
  private readonly routes: PhoneRoute[];

  constructor() {
    this.routes = parsePhoneRoutes(process.env.TWILIO_PHONE_ROUTES_JSON ?? '[]');
  }

  findByTwilioNumber(number: string): PhoneRoute | undefined {
    return this.routes.find((route) => route.enabled && route.twilioNumber === number);
  }
}
