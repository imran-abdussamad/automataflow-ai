import { PhoneRoute } from './phone.types';

export type SmsConversationStatus = 'active' | 'human_handoff' | 'closed' | 'opted_out';
export type SmsConversationQuestion = 'damage_type' | 'active_leak' | 'urgency' | 'property_address' | 'none';
export type RoofingUrgency = 'emergency' | 'urgent' | 'routine';

export interface SmsConversationState {
  id: string;
  status: SmsConversationStatus;
  damageType: string | null;
  urgency: RoofingUrgency | null;
  activeLeak: boolean | null;
  propertyAddress: string | null;
  lastQuestion: SmsConversationQuestion;
  requiresHuman: boolean;
}

export interface TwilioInboundSmsPayload {
  MessageSid: string;
  From: string;
  To: string;
  Body: string;
}

export interface InboundSmsResult {
  conversation: SmsConversationState;
  duplicate: boolean;
}

export interface SmsRouteContext {
  route: PhoneRoute;
  payload: TwilioInboundSmsPayload;
}
