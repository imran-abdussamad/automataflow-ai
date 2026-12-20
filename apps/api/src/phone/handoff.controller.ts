import { BookingChangesService } from './booking-changes.service';
import {
  BadRequestException,
  NotFoundException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { stagingSimulationEnabled, assertStagingSimulationConfig } from './staging-simulation';
import { z } from 'zod';
import { DashboardAuthGuard } from './dashboard-auth.guard';
import { HandoffPersistenceService } from './handoff-persistence.service';
import { InspectionBookingService } from './inspection-booking.service';
import { HandoffMessagingService } from './handoff-messaging.service';

const uuidSchema = z.string().uuid();
const statusSchema = z.object({
  organisationId: uuidSchema,
  status: z.enum(['pending', 'contacted', 'dismissed']),
});
const replySchema = z.object({
  organisationId: uuidSchema,
  clientMessageId: uuidSchema,
  body: z.string().trim().min(1).max(1500),
});
const bookingSchema = z.object({
  organisationId: uuidSchema,
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  timeZone: z.string().min(1).max(100),
});

function parseUuid(value: string, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new BadRequestException(label + ' must be a valid UUID');
  return parsed.data;
}

@Controller('dashboard')
@UseGuards(DashboardAuthGuard)
export class HandoffController {
  constructor(
    private readonly handoffs: HandoffPersistenceService,
    private readonly bookings: InspectionBookingService,
    private readonly messaging: HandoffMessagingService,
    private readonly changes: BookingChangesService,
    private readonly database: DatabaseService,
  ) {}

  @Get('booking-changes')
  async unresolvedBookings(@Query('organisationId') org: string) {
    return this.database.query(
      `SELECT id,revision,change_id,starts_at,ends_at,target_start,target_end,target_zone,
       change_attempts,retry_at,CASE WHEN retry_at IS NULL THEN 'review' ELSE 'pending' END AS change_status
       FROM inspection_bookings WHERE organisation_id=$1 AND change_id IS NOT NULL
       ORDER BY retry_at NULLS FIRST,updated_at LIMIT 100`, [parseUuid(org,'organisationId')]);
  }

  @Post('bookings/:bookingId/retry')
  async retryChange(@Param('bookingId') bookingId: string, @Body() body: unknown) {
    const parsed = z.object({ organisationId: uuidSchema, changeId: uuidSchema }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid booking retry');
    return this.changes.retry(parsed.data.organisationId, parseUuid(bookingId,'bookingId'), parsed.data.changeId);
  }

  @Get('bookings/page/:page')
  async inspectionPage(@Param('page') page: string, @Query('organisationId') org: string) {
    if (!/^(0|[1-9][0-9]{0,5})$/.test(page)) throw new BadRequestException('Invalid page');
    const rows = await this.database.query(
      `SELECT id, customer_number, property_address, starts_at, ends_at, time_zone, revision,
        change_id, target_start, target_end, target_zone,
        CASE WHEN change_id IS NULL THEN NULL WHEN retry_at IS NULL THEN 'review' ELSE 'pending' END AS change_status
       FROM inspection_bookings WHERE organisation_id=$1 AND status='confirmed'
         AND (starts_at>now() OR change_id IS NOT NULL)
       ORDER BY (change_id IS NOT NULL) DESC, starts_at, id LIMIT 11 OFFSET $2`,
      [parseUuid(org,'organisationId'), Number(page)*10]);
    return { items: rows.slice(0,10), hasMore: rows.length>10 };
  }

  @Get('bookings/:bookingId')
  async bookingState(@Param('bookingId') bookingId: string, @Query('organisationId') org: string) {
    const [row] = await this.database.query(
      `SELECT id,status,starts_at,ends_at,time_zone,revision,change_id,target_start,target_end,target_zone,
       CASE WHEN change_id IS NULL THEN NULL WHEN retry_at IS NULL THEN 'review' ELSE 'pending' END AS change_status
       FROM inspection_bookings WHERE id=$1 AND organisation_id=$2`,
      [parseUuid(bookingId,'bookingId'),parseUuid(org,'organisationId')]);
    if (!row) throw new NotFoundException('Booking not found');
    return row;
  }

  @Post('bookings/:bookingId/reschedule')
  async reschedule(@Param('bookingId') bookingId: string, @Body() body: unknown) {
    const parsed = bookingSchema.extend({ revision: z.number().int().nonnegative() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid reschedule request');
    return this.changes.request(parsed.data.organisationId, parseUuid(bookingId,'bookingId'),
      parsed.data.revision, this.bookings.parseBookingInput(parsed.data));
  }

  @Post('bookings/:bookingId/cancel')
  async cancel(@Param('bookingId') bookingId: string, @Body() body: unknown) {
    const parsed = z.object({ organisationId: uuidSchema, revision: z.number().int().nonnegative() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid cancellation request');
    return this.changes.request(parsed.data.organisationId, parseUuid(bookingId,'bookingId'), parsed.data.revision, null);
  }

  @Post('handoffs/:conversationId/follow-ups')
  async scheduleFollowUps(@Param('conversationId') conversationId: string, @Body() body: unknown) {
    const id = parseUuid(conversationId, 'conversationId');
    const parsed = z.object({organisationId:uuidSchema,kind:z.enum(['quote','review']),referenceId:uuidSchema,reviewUrl:z.string().url().startsWith('https://').max(500).optional(),jobCompleted:z.literal(true).optional()}).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid follow-up request');
    const input=parsed.data;
    if (process.env.CUSTOMER_FOLLOWUPS_ENABLED !== 'true') throw new BadRequestException('Follow-ups disabled');
    if (input.kind==='review' && (!input.jobCompleted || !input.reviewUrl)) throw new BadRequestException('Completed job and review URL required');
    return this.database.transaction(async tx => {
      const rows=await tx.unsafe(`SELECT c.customer_number,c.status,r.twilio_number,r.enabled FROM sms_conversations c JOIN phone_routes r ON r.id=c.phone_route_id AND r.organisation_id=c.organisation_id WHERE c.id=$1 AND c.organisation_id=$2 FOR UPDATE OF c,r`,[id,input.organisationId]) as unknown as Array<{customer_number:string;status:string;twilio_number:string;enabled:boolean}>;
      const row=rows[0];
      if (!row || !row.enabled || row.status==='opted_out') throw new BadRequestException('Customer not eligible');
      let queued=0;
      for (const day of input.kind==='quote'?[1,3,7,14]:[0]) {
        const key=input.organisationId+':'+input.kind+':'+input.referenceId+':'+day;
        const existing=await tx.unsafe('SELECT id FROM sms_outbox WHERE idempotency_key=$1',[key]);
        if (existing.length) continue;
        const message=input.kind==='quote'?'Following up on your roofing quote. Do you have any questions? Reply STOP to opt out.':'Thank you for choosing our roofing team. We welcome your honest feedback: '+input.reviewUrl+' Reply STOP to opt out.';
        const m=await tx.unsafe("INSERT INTO sms_messages(organisation_id,conversation_id,direction,body,status) VALUES ($1,$2,'outbound',$3,'queued') RETURNING id",[input.organisationId,id,message]) as unknown as Array<{id:string}>;
        if (!m[0]) throw new Error('Follow-up message insert failed');
        const o=await tx.unsafe("INSERT INTO sms_outbox(organisation_id,conversation_id,sms_message_id,idempotency_key,to_number,from_number,body,available_at) VALUES ($1,$2,$3,$4,$5,$6,$7,NOW()+$8::int*interval '1 day') ON CONFLICT(idempotency_key) DO NOTHING RETURNING id",[input.organisationId,id,m[0].id,key,row.customer_number,row.twilio_number,message,day]);
        if (!o.length) await tx.unsafe('DELETE FROM sms_messages WHERE id=$1',[m[0].id]); else queued++;
      }
      return {queued};
    });
  }

  @Get('diagnostics')
  async diagnostics(@Query('organisationId') organisationId?: string) {
    const orgId = parseUuid(organisationId ?? '', 'organisationId');
    assertStagingSimulationConfig();
    const rows = await this.database.query<{ exists: boolean; overdue: number; review: number }>(
      `SELECT EXISTS (SELECT 1 FROM organisations WHERE id = $1) AS exists,
         COUNT(*) FILTER (WHERE status IN ('pending','failed') AND available_at < NOW() - INTERVAL '1 minute')::int AS overdue,
         COUNT(*) FILTER (WHERE status = 'dead_letter' AND last_error ILIKE '%reconcile%')::int AS review
       FROM sms_outbox WHERE organisation_id = $1 AND status IN ('pending','failed','dead_letter')`, [orgId],
    );
    return {
      status: 'ok',
      database: 'ok',
      smsOverdue: rows[0]?.overdue,
      smsNeedsReview: rows[0]?.review,
      organisationConfigured: rows[0]?.exists === true,
      stagingSimulation: stagingSimulationEnabled(),
      phoneProvider: process.env.PHONE_PROVIDER_MODE === 'twilio' ? 'twilio' :
        (process.env.PHONE_PROVIDER_MODE ?? 'mock') === 'mock' ? 'mock' : 'invalid',
      calendarProvider: process.env.CALENDAR_PROVIDER_MODE === 'google' ? 'google' :
        (process.env.CALENDAR_PROVIDER_MODE ?? 'mock') === 'mock' ? 'mock' : 'invalid',
    };
  }

  @Get('confirmation-recovery')
  async confirmationRecovery(@Query('organisationId') organisationId?: string) {
    const orgId = parseUuid(organisationId ?? '', 'organisationId');
    return { items: await this.handoffs.listMissingConfirmations(orgId) };
  }

  @Post('confirmation-recovery/:bookingId')
  async recoverConfirmation(@Param('bookingId') bookingId: string, @Body() body: unknown) {
    const id = parseUuid(bookingId, 'bookingId');
    const parsed = z.object({ organisationId: uuidSchema, providerVerifiedNotSent: z.literal(true) }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException('Explicit provider verification required');
    return this.handoffs.recoverHistoricalConfirmation(parsed.data.organisationId, id);
  }

  @Get('calendar-recovery')
  async calendarRecovery(@Query('organisationId') organisationId?: string) {
    const orgId = parseUuid(organisationId ?? '', 'organisationId');
    const items = await this.database.query(
      "SELECT id, conversation_id, starts_at, ends_at, updated_at, CASE WHEN failure_reason='calendar-recovery:review' THEN 'review' WHEN failure_reason LIKE 'calendar-recovery:%' THEN 'retrying' ELSE 'unclassified' END AS recovery_status FROM inspection_bookings WHERE organisation_id=$1 AND status='pending' ORDER BY updated_at LIMIT 100",
      [orgId],
    );
    return { items };
  }

  @Get('handoffs')
  async listHandoffs(@Query('organisationId') organisationId?: string) {
    const orgId = parseUuid(organisationId ?? '', 'organisationId');
    return { items: await this.handoffs.listHandoffs(orgId) };
  }

  @Get('handoffs/:conversationId/messages')
  async listMessages(
    @Param('conversationId') conversationId: string,
    @Query('organisationId') organisationId?: string,
  ) {
    const orgId = parseUuid(organisationId ?? '', 'organisationId');
    const id = parseUuid(conversationId, 'conversationId');
    return { items: await this.handoffs.listMessages(orgId, id) };
  }

  @Patch('handoffs/:conversationId/status')
  async updateHandoffStatus(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const id = parseUuid(conversationId, 'conversationId');
    const parsed = statusSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid handoff status update',
        issues: parsed.error.flatten(),
      });
    }
    await this.handoffs.updateHandoffStatus(parsed.data.organisationId, id, parsed.data.status);
    return { conversationId: id, handoffStatus: parsed.data.status };
  }


  @Post('handoffs/:conversationId/reply')
  async sendTeamReply(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const id = parseUuid(conversationId, 'conversationId');
    const parsed = replySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid team reply',
        issues: parsed.error.flatten(),
      });
    }
    const { organisationId, ...input } = parsed.data;
    return this.messaging.sendReply(organisationId, id, input);
  }

  @Post('handoffs/:conversationId/availability')
  async checkAvailability(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const id = parseUuid(conversationId, 'conversationId');
    const parsed = bookingSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid availability request',
        issues: parsed.error.flatten(),
      });
    }
    const { organisationId, ...input } = parsed.data;
    return this.bookings.checkAvailability(organisationId, id, input);
  }

  @Post('handoffs/:conversationId/book')
  async bookInspection(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const id = parseUuid(conversationId, 'conversationId');
    const parsed = bookingSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid inspection booking request',
        issues: parsed.error.flatten(),
      });
    }
    const { organisationId, ...input } = parsed.data;
    return this.bookings.book(organisationId, id, input);
  }
}
