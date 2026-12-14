import {
  BadRequestException,
  Controller,
  Headers,
  Header,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { TwilioSignatureService } from './twilio-signature.service';
import { TwilioInboundSmsPayload } from './sms-conversation.types';
import { RoofingSmsConversationService } from './roofing-sms-conversation.service';

const inboundSmsSchema = z.object({
  MessageSid: z.string().min(1).max(64),
  From: z.string().regex(/^\+[1-9]\d{7,14}$/),
  To: z.string().regex(/^\+[1-9]\d{7,14}$/),
  Body: z.string().max(1600),
}).passthrough();

@Controller('webhooks/twilio')
export class TwilioSmsWebhookController {
  constructor(
    private readonly conversations: RoofingSmsConversationService,
    private readonly signatures: TwilioSignatureService,
  ) {}

  @Post('sms')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  async incomingSms(
    @Req() request: Request,
    @Headers('x-twilio-signature') signature?: string,
  ): Promise<string> {
    if (!request.is('application/x-www-form-urlencoded')) {
      throw new BadRequestException('Twilio SMS webhooks must use application/x-www-form-urlencoded');
    }

    this.signatures.assertValid(request, signature);
    const parsed = inboundSmsSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid Twilio inbound SMS payload',
        issues: parsed.error.flatten(),
      });
    }

    await this.conversations.handleInbound(parsed.data as TwilioInboundSmsPayload);
    return '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
  }
}
