import { BadRequestException, Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { DatabaseService } from '../database/database.service';
import { TwilioSignatureService } from './twilio-signature.service';

@Controller('webhooks/twilio')
export class SmsDeliveryController {
  constructor(private readonly db: DatabaseService, private readonly signatures: TwilioSignatureService) {}
  @Post('sms-status')
  @HttpCode(204)
  async receipt(@Req() request: Request, @Headers('x-twilio-signature') signature?: string) {
    if (!request.is('application/x-www-form-urlencoded')) throw new BadRequestException('Invalid content type');
    this.signatures.assertValid(request, signature);
    const parsed=z.object({MessageSid:z.string().regex(/^SM[a-fA-F0-9]{32}$/),MessageStatus:z.enum(['queued','sending','sent','delivered','failed','undelivered']),AccountSid:z.string()}).safeParse(request.body);
    if (!parsed.success || !process.env.TWILIO_ACCOUNT_SID || parsed.data.AccountSid!==process.env.TWILIO_ACCOUNT_SID) throw new BadRequestException('Invalid delivery receipt');
    await this.db.query(`INSERT INTO sms_delivery_receipts(provider_sid,status) VALUES ($1,$2)
      ON CONFLICT(provider_sid) DO UPDATE SET status=EXCLUDED.status,updated_at=NOW()
      WHERE sms_delivery_receipts.status NOT IN ('delivered','failed','undelivered')
      AND (CASE EXCLUDED.status WHEN 'queued' THEN 1 WHEN 'sending' THEN 2 WHEN 'sent' THEN 3 ELSE 4 END)
      >= (CASE sms_delivery_receipts.status WHEN 'queued' THEN 1 WHEN 'sending' THEN 2 WHEN 'sent' THEN 3 ELSE 4 END)`,[parsed.data.MessageSid,parsed.data.MessageStatus]);
  }
}
