import {
  BadRequestException,
  Controller,
  Headers,
  Header,
  HttpCode,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { PhoneService } from './phone.service';
import { TwilioSignatureService } from './twilio-signature.service';
import { TwilioVoicePayload } from './phone.types';

const callPayloadSchema = z.object({
  CallSid: z.string().min(1).max(64),
  From: z.string().min(1).max(64),
  To: z.string().regex(/^\+[1-9]\d{7,14}$/),
  DialCallStatus: z.string().max(32).optional(),
}).passthrough();

@Controller('webhooks/twilio')
export class PhoneWebhookController {
  private readonly logger = new Logger(PhoneWebhookController.name);

  constructor(
    private readonly phone: PhoneService,
    private readonly signatures: TwilioSignatureService,
  ) {}

  @Post('voice')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  async incomingVoice(
    @Req() request: Request,
    @Headers('x-twilio-signature') signature?: string,
  ): Promise<string> {
    this.assertFormRequest(request);
    this.signatures.assertValid(request, signature);
    const payload = this.parsePayload(request.body);
    return this.phone.handleIncomingCall(payload);
  }

  @Post('dial-result')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  async dialResult(
    @Req() request: Request,
    @Headers('x-twilio-signature') signature?: string,
  ): Promise<string> {
    this.assertFormRequest(request);
    this.signatures.assertValid(request, signature);
    const payload = this.parsePayload(request.body);
    if (!payload.DialCallStatus) {
      throw new BadRequestException('DialCallStatus is required for the dial-result webhook');
    }

    const routeNumber = request.query.twilioNumber;
    if (typeof routeNumber !== 'string' || !/^\+[1-9]\d{7,14}$/.test(routeNumber)) {
      throw new BadRequestException('A valid originating twilioNumber query parameter is required');
    }

    this.logger.log('Received Twilio dial-result callback');
    return this.phone.handleDialResult(payload, routeNumber);
  }

  private assertFormRequest(request: Request): void {
    if (!request.is('application/x-www-form-urlencoded')) {
      throw new BadRequestException('Twilio webhooks must use application/x-www-form-urlencoded');
    }
  }

  private parsePayload(body: unknown): TwilioVoicePayload {
    const parsed = callPayloadSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid Twilio voice webhook payload',
        issues: parsed.error.flatten(),
      });
    }

    return parsed.data as TwilioVoicePayload;
  }
}
