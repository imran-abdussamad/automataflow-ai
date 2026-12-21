import { Injectable, Logger } from '@nestjs/common';
import { PhoneOutboxProcessor } from './phone-outbox.processor';
import { PhoneRoute } from './phone.types';
import { PhoneRouteRegistry } from './phone-route.registry';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { SmsBookingCoordinatorService } from './sms-booking-coordinator.service';
import {
  RoofingUrgency,
  SmsConversationState,
  TwilioInboundSmsPayload,
} from './sms-conversation.types';

function classifyDamage(message: string): string | null {
  const text = message.toLowerCase();
  if (/leak|water coming|water damage|ceiling stain|dripping/.test(text)) return 'roof_leak';
  if (/storm|hail|wind damage|fallen branch/.test(text)) return 'storm_damage';
  if (/shingle|tile missing|missing tile|loose tile/.test(text)) return 'missing_shingles';
  if (/inspection|inspect|check the roof|roof check/.test(text)) return 'inspection';
  if (/replace roof|new roof|roof replacement/.test(text)) return 'roof_replacement';
  if (/roof repair|repair my roof|damaged roof/.test(text)) return 'roof_repair';
  return null;
}

function parseYesNo(message: string): boolean | null {
  const text = message.trim().toLowerCase();
  if (/^(yes|yeah|yep|correct)\b/.test(text) || /^(water is coming in|actively leaking)[.! ]*$/.test(text)) return true;
  if (/^(no|nope|not now)\b/.test(text) || /^(it stopped|not currently)[.! ]*$/.test(text)) return false;
  return null;
}

function parseUrgency(message: string): RoofingUrgency | null {
  const text = message.toLowerCase();
  const priority = text.replace(/\b(?:not\s+urgent|non[\s-]?urgent|not\s+an?\s+emergency)\b/g, 'routine');
  if (/\b(today|right away|asap|urgent|emergency|immediately)\b/.test(priority)) return 'urgent';
  if (/routine|next week|when available|no rush/.test(priority)) return 'routine';
  if (/few days|this week|soon/.test(text)) return 'urgent';
  return null;
}

function isStopKeyword(message: string): boolean {
  return /^(stop|stopall|unsubscribe|cancel|end|quit)\s*[.!]*$/i.test(message.trim());
}

function isStartKeyword(message: string): boolean {
  return /^(start|unstop)\s*[.!]*$/i.test(message.trim());
}

function isHelpKeyword(message: string): boolean {
  return /^(help|info)\s*[.!]*$/i.test(message.trim());
}

@Injectable()
export class RoofingSmsConversationService {
  private readonly logger = new Logger(RoofingSmsConversationService.name);

  constructor(
    private readonly routes: PhoneRouteRegistry,
    private readonly persistence: SmsConversationPersistenceService,
    private readonly outbox: PhoneOutboxProcessor,
    private readonly bookingCoordinator: SmsBookingCoordinatorService,
  ) {}

  async handleInbound(payload: TwilioInboundSmsPayload): Promise<void> {
    const route = await this.routes.findByTwilioNumber(payload.To);
    if (!route) {
      this.logger.warn('Inbound SMS received for an unconfigured AutomataFlow number');
      return;
    }

    const inbound = await this.persistence.recordInbound(route, payload);
    if (inbound.duplicate) {
      this.logger.log('Ignored duplicate inbound SMS provider event');
      return;
    }

    const message = payload.Body.trim();
    let state = inbound.conversation;

    if (isStopKeyword(message)) {
      state = {
        ...state,
        status: 'opted_out',
        requiresHuman: false,
        lastQuestion: 'none',
      };
      await this.persistence.updateConversation(state);
      await this.persistence.cancelPendingReplies(state.id);
      this.logger.log('Customer SMS opt-out recorded');
      return;
    }

    if (isStartKeyword(message)) {
      state = {
        ...state,
        status: 'active',
        damageType: null,
        urgency: null,
        activeLeak: null,
        propertyAddress: null,
        requiresHuman: false,
        lastQuestion: 'damage_type',
      };
      await this.persistence.updateConversation(state);
      await this.reply(route, state, payload,
        'You are opted back in to messages from this roofing team. Reply STOP at any time to opt out. How can we help with your roof?');
      return;
    }

    if (state.status === 'opted_out') return;

    if (isHelpKeyword(message)) {
      await this.reply(route, state, payload,
        'AutomataFlow Roofing: reply with your roofing issue and we will help route your request. A team member confirms inspection times. Reply STOP to opt out.');
      return;
    }

    // Qualified non-emergency leads can select an inspection time by SMS.
    if (state.status === 'human_handoff' && state.lastQuestion === 'none') {
      await this.bookingCoordinator.handleCustomerReply(route, state, payload, message);
      return;
    }

    if (state.status === 'closed') {
      state = { ...state, status: 'active', requiresHuman: false, lastQuestion: 'damage_type' };
    }

    state = this.applyCustomerAnswer(state, message);

    let response: string;
    if (!state.damageType) {
      state = { ...state, lastQuestion: 'damage_type' };
      response = 'Thanks for getting back to us. What do you need help with: a roof leak, storm damage, missing shingles, roof repair, or an inspection?';
    } else if (state.urgency === null && state.damageType === 'roof_leak' && state.activeLeak === null) {
      state = { ...state, lastQuestion: 'active_leak' };
      response = 'Is water actively coming into the property right now? Please reply yes or no.';
    } else if (state.urgency === null) {
      state = { ...state, lastQuestion: 'urgency' };
      response = 'How urgent is the roofing issue: do you need help today, within the next few days, or is this a routine inspection?';
    } else if (!state.propertyAddress) {
      state = { ...state, lastQuestion: 'property_address' };
      response = 'What is the full address of the property that needs the roofing inspection?';
    } else {
      state = {
        ...state,
        status: 'human_handoff',
        requiresHuman: true,
        lastQuestion: 'none',
      };
      response = state.urgency === 'emergency'
        ? 'Thank you. I have marked this request as urgent for the roofing team. Please keep clear of any unsafe areas and electrical hazards. A team member will contact you to coordinate the next step. No inspection time has been booked yet.'
        : 'Thank you. I have passed your roofing request and property address to the team for follow-up. A team member will contact you to confirm an inspection time. No appointment has been booked yet.';
    }

    await this.persistence.updateConversation(state);
    if (state.urgency === 'emergency' && state.status === 'human_handoff' && state.propertyAddress) {
      try {
        await this.bookingCoordinator.notifyEmergencyOwner(route, state, payload);
      } catch (error) {
        this.logger.error('Emergency owner alert could not be queued: ' +
          (error instanceof Error ? error.message : 'unknown error'));
      }
      await this.reply(route, state, payload, response);
      return;
    }
    if (state.urgency !== 'emergency' && state.status === 'human_handoff') {
      await this.bookingCoordinator.offerSlots(route, state, payload);
      return;
    }
    await this.reply(route, state, payload, response);
  }

  private applyCustomerAnswer(
    state: SmsConversationState,
    message: string,
  ): SmsConversationState {
    let next = { ...state };

    if (next.lastQuestion === 'damage_type') {
      next.damageType = classifyDamage(message) ?? next.damageType;
    } else if (next.lastQuestion === 'active_leak') {
      const active = parseYesNo(message);
      if (active !== null) {
        next.activeLeak = active;
        next.urgency = active ? 'emergency' : 'urgent';
        if (active) {
          next.status = 'human_handoff';
          next.requiresHuman = true;
        }
      }
    } else if (next.lastQuestion === 'urgency') {
      next.urgency = parseUrgency(message) ?? next.urgency;
    } else if (next.lastQuestion === 'property_address') {
      const candidate = message.trim();
      if (candidate.length >= 6 && !/^(skip|not sure|unknown|same as caller)$/i.test(candidate)) {
        next.propertyAddress = candidate.slice(0, 300);
      }
    }

    if (!next.damageType) {
      next.damageType = classifyDamage(message) ?? null;
    }

    if (next.damageType === 'roof_leak' && next.activeLeak === null) {
      const active = parseYesNo(message);
      if (active !== null) {
        next.activeLeak = active;
        next.urgency = active ? 'emergency' : 'urgent';
      }
    }

    if (!next.urgency && next.damageType !== 'roof_leak') {
      next.urgency = parseUrgency(message);
    }

    return next;
  }

  private async reply(
    route: PhoneRoute,
    state: SmsConversationState,
    payload: TwilioInboundSmsPayload,
    body: string,
  ): Promise<void> {
    const outboxId = await this.persistence.enqueueReply(route, state, payload, body);
    if (outboxId) await this.outbox.processById(outboxId);
  }
}
