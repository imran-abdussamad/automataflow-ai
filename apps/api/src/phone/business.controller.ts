import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { DatabaseService } from '../database/database.service';
import { DashboardAuthGuard } from './dashboard-auth.guard';
import { BillingService,billingMode } from './billing';
import { mailReady,metrics,Settings } from './operations';
import { scheduleSchema } from './onboard';
import { stagingSimulationEnabled } from './staging-simulation';

const reviewSchema=z.object({team:z.boolean(),call:z.boolean(),calendar:z.boolean()}).strict();
const request=z.object({organisationId:z.string().uuid()}).strict();
function providers() {
  const env=process.env;
  const live=!stagingSimulationEnabled();
  return {
    phoneLive:live && env.PHONE_PROVIDER_MODE==='twilio' && !!env.TWILIO_ACCOUNT_SID &&
      !!env.TWILIO_AUTH_TOKEN && !!env.TWILIO_WEBHOOK_BASE_URL &&
      !!env.TWILIO_API_KEY_SID===!!env.TWILIO_API_KEY_SECRET,
    calendarLive:live && env.CALENDAR_PROVIDER_MODE==='google' && !!env.GOOGLE_CALENDAR_ID &&
      !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET && !!env.GOOGLE_REFRESH_TOKEN
  };
}
function orgId(body:unknown) {
  const parsed=request.safeParse(body);
  if(!parsed.success) throw new BadRequestException('Invalid organisation');
  return parsed.data.organisationId;
}

@Controller('dashboard/business')
@UseGuards(DashboardAuthGuard)
export class BusinessController {
  constructor(private readonly db:DatabaseService,private readonly billing:BillingService) {}

  @Get()
  async read(@Query('organisationId') organisationId:string) {
    const id=orgId({organisationId});
    const [r]=await this.db.query<{name:string;settings:Settings & {review?:unknown};numbers:string[];config_version:number;status:string|null;
      portal:boolean;routes:number;last_report:Date|null;checked_at:Date|null}>(`
      SELECT o.name,o.settings,o.config_version,b.status,b.checked_at,b.customer_id IS NOT NULL AS portal,
      ARRAY(SELECT right(twilio_number,4) FROM phone_routes WHERE organisation_id=o.id AND enabled ORDER BY twilio_number) AS numbers,
      (SELECT count(*)::int FROM phone_routes WHERE organisation_id=o.id AND enabled) AS routes,
      (SELECT max(accepted_at) FROM business_mail WHERE organisation_id=o.id AND purpose='weekly') AS last_report
      FROM organisations o LEFT JOIN business_billing b ON b.organisation_id=o.id WHERE o.id=$1`,[id]);
    if(!r) throw new NotFoundException('Business missing');
    const env=process.env;
    const review=reviewSchema.safeParse(r.settings.review);
    return {numbers:r.numbers,review:review.success?review.data:null,
      ...providers(),
      name:r.name,version:r.config_version,weekly:r.settings.weekly===true,schedule:r.settings.schedule || {
      zone:env.BOOKING_TIME_ZONE||'UTC',start:Number(env.BOOKING_START_HOUR||9),end:Number(env.BOOKING_END_HOUR||17),
      minutes:Number(env.BOOKING_SLOT_MINUTES||30)},routes:r.routes,lastReport:r.last_report,simulation:stagingSimulationEnabled(),
      mail:mailReady('weekly'),alerts:mailReady('alert'),billing:billingMode(),status:r.status,checkedAt:r.checked_at,
      portal:r.portal,metrics:await metrics(this.db,id)};
  }

  @Post()
  async save(@Body() body:unknown) {
    const parsed=request.extend({name:z.string().trim().min(2).max(90),version:z.number().int().nonnegative(),
      schedule:scheduleSchema,weekly:z.boolean(),review:reviewSchema.optional()}).strict().safeParse(body);
    if(!parsed.success) throw new BadRequestException('Check business name, time zone, hours and duration');
    const {organisationId,name,schedule,weekly,version,review}=parsed.data;
    const {phoneLive,calendarLive}=providers();
    if((review?.call && !phoneLive) || (review?.calendar && !calendarLive)) {
      throw new BadRequestException('Connect live services before confirming tests');
    }
    if(weekly && !mailReady('weekly')) throw new BadRequestException('Configure report delivery first');
    return this.db.transaction(async tx=>{
      const [row]=await tx.unsafe(`UPDATE organisations SET name=$2,settings=settings||$3::text::jsonb,
        config_version=config_version+1,updated_at=now() WHERE id=$1 AND config_version=$4 RETURNING id`,
        [organisationId,name,JSON.stringify({schedule,weekly,review:review??null}),version]);
      if(!row) throw new ConflictException('Business changed. Refresh before saving.');
      if(!weekly) await tx.unsafe(`UPDATE business_mail SET next_at=NULL,payload='{}'::jsonb
        WHERE organisation_id=$1 AND purpose='weekly' AND accepted_at IS NULL`,[organisationId]);
      return {saved:true};
    });
  }

  @Post('checkout') checkout(@Body() body:unknown){return this.billing.checkout(orgId(body));}
  @Post('portal') portal(@Body() body:unknown){return this.billing.portal(orgId(body));}
  @Post('sync') async sync(@Body() body:unknown){return {status:await this.billing.sync(orgId(body))};}
}
