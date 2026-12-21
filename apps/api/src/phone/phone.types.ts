export type PhoneRouteMode = 'dedicated_number' | 'existing_number_forward';

export interface PhoneRoute {
  id: string;
  organisationId: string;
  twilioNumber: string;
  mode: PhoneRouteMode;
  forwardTo?: string;
  businessNumber?: string;
  enabled: boolean;
  schedule?: {zone:string;start:number;end:number;minutes:number};
}

export interface TwilioVoicePayload {
  CallSid: string;
  From: string;
  To: string;
  DialCallStatus?: string;
}

export interface SmsSendInput {
  to: string;
  from: string;
  body: string;
}

export interface SmsSendResult {
  sid: string;
  status: string;
  simulated: boolean;
}
