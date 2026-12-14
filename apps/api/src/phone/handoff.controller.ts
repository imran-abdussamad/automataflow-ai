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
  ) {}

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
