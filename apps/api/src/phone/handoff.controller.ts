import {
  BadRequestException,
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
    private readonly database: DatabaseService,
  ) {}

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
