import { ConflictException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { HandoffPersistenceService } from './handoff-persistence.service';
import { PhoneRouteRegistry } from './phone-route.registry';
import { SmsConversationPersistenceService } from './sms-conversation.persistence';
import { PhoneOutboxProcessor } from './phone-outbox.processor';

const replySchema = z.object({
  clientMessageId: z.string().uuid(),
  body: z.string().trim().min(1).max(1500),
});

@Injectable()
export class HandoffMessagingService {
  constructor(
    private readonly handoffs: HandoffPersistenceService,
    private readonly routes: PhoneRouteRegistry,
    private readonly messages: SmsConversationPersistenceService,
    private readonly outbox: PhoneOutboxProcessor,
  ) {}

  async sendReply(
    organisationId: string,
    conversationId: string,
    input: unknown,
  ): Promise<{ queued: boolean; duplicate: boolean }> {
    const parsed = replySchema.safeParse(input);
    if (!parsed.success) {
      throw new ConflictException({
        message: 'Invalid team reply',
        issues: parsed.error.flatten(),
      });
    }

    const context = await this.handoffs.getReplyContext(organisationId, conversationId);
    const route = await this.routes.findById(context.phoneRouteId, organisationId);
    if (!route) throw new ConflictException('The phone route for this lead is disabled or unavailable');

    const outboxId = await this.messages.enqueueHumanReply(
      route,
      conversationId,
      parsed.data.clientMessageId,
      context.customerNumber,
      parsed.data.body,
    );
    if (!outboxId) return { queued: false, duplicate: true };

    await this.outbox.processById(outboxId);
    return { queued: true, duplicate: false };
  }
}
