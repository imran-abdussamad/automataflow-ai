import { ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { stagingSimulationEnabled } from './staging-simulation';

type Bill={request_id:string; session_id:string|null; customer_id:string|null; subscription_id:string|null; status:string; stale:boolean};
type StripeRecord={id:string;url?:string;status?:string;client_reference_id?:string;customer?:string;subscription?:string;livemode:boolean};

export function billingMode() {
  const key=process.env.STRIPE_SECRET_KEY || '';
  if(process.env.BILLING_MODE==='test' && key.startsWith('sk_test_')) return 'test';
  if(!stagingSimulationEnabled() && process.env.BILLING_MODE==='live' && key.startsWith('sk_live_')) return 'live';
  return 'disabled';
}

function returnUrl() {
  const base=new URL(process.env.DASHBOARD_ORIGIN || 'https://invalid.invalid');
  if(!process.env.DASHBOARD_ORIGIN || base.protocol!=='https:' || base.username || base.password) throw new ServiceUnavailableException('Configure dashboard origin');
  return base.origin+'/dashboard';
}

async function stripe(path:string, params?:Record<string,string>, key?:string):Promise<StripeRecord> {
  const mode=billingMode();
  if(mode==='disabled') throw new ServiceUnavailableException('Billing is disabled');
  try {
    const response=await fetch('https://api.stripe.com/v1/'+path,{
      method:params?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,
        ...(key?{'Idempotency-Key':key}:{})},body:params?new URLSearchParams(params):undefined,
    });
    if(!response.ok) throw new Error();
    const record=await response.json() as StripeRecord;
    if(!record.id || record.livemode!==(mode==='live')) throw new Error();
    return record;
  } catch {throw new ServiceUnavailableException('Stripe unavailable. Refresh billing before retrying.');}
}

function hosted(url:string|undefined,host:string) {
  if(!url || !url.startsWith('https://'+host+'/')) throw new ServiceUnavailableException('Invalid billing destination');
  return {url};
}

@Injectable()
export class BillingService {
  constructor(private readonly db:DatabaseService) {}

  async sync(org:string) {
    const [bill]=await this.db.query<Bill>('SELECT * FROM business_billing WHERE organisation_id=$1',[org]);
    if(!bill?.session_id || billingMode()==='disabled') return bill?.status || 'not started';
    let customer=bill.customer_id, subscription=bill.subscription_id;
    let status='open';
    if(!subscription) {
      const checkout=await stripe('checkout/sessions/'+encodeURIComponent(bill.session_id));
      if(checkout.id!==bill.session_id || checkout.client_reference_id!==org) throw new ConflictException('Checkout scope mismatch');
      if(checkout.status==='expired') status='expired';
      if(checkout.status==='complete') {
        if(!checkout.customer || !checkout.subscription) throw new ConflictException('Checkout pending reconciliation');
        customer=checkout.customer;
        subscription=checkout.subscription;
      }
    }
    if(subscription) {
      const current=await stripe('subscriptions/'+encodeURIComponent(subscription));
      if(!customer || current.customer!==customer || current.id!==subscription || !current.status) throw new ConflictException('Subscription scope mismatch');
      status=current.status;
    }
    await this.db.query(`UPDATE business_billing SET status=$3,customer_id=$4,subscription_id=$5,checked_at=now()
      WHERE organisation_id=$1 AND request_id=$2 AND (subscription_id IS NULL OR subscription_id=$5)`,
      [org,bill.request_id,status,customer,subscription]);
    return status;
  }

  async checkout(org:string) {
    const url=returnUrl();
    if(billingMode()==='disabled') throw new ServiceUnavailableException('Billing disabled');
    await this.db.query(`INSERT INTO business_billing(organisation_id) VALUES ($1)
      ON CONFLICT(organisation_id) DO UPDATE SET request_id=gen_random_uuid(), started_at=now(),
        status='starting',session_id=NULL,checked_at=NULL WHERE business_billing.status='expired'
        AND business_billing.subscription_id IS NULL`,[org]);
    const [bill]=await this.db.query<Bill>(`SELECT *,started_at<now()-interval '22 hours' AS stale
      FROM business_billing WHERE organisation_id=$1`,[org]);
    if(!bill || bill.subscription_id) throw new ConflictException('Use the billing portal for this subscription');
    if(!bill.session_id && bill.stale) throw new ConflictException('Reconcile checkout with Stripe before retrying');
    const session=bill.session_id ? await stripe('checkout/sessions/'+encodeURIComponent(bill.session_id)) :
      await stripe('checkout/sessions',{
        mode:'subscription',client_reference_id:org,success_url:url,cancel_url:url,
        'subscription_data[metadata][organisation_id]':org,
        'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'29700',
        'line_items[0][price_data][recurring][interval]':'month',
        'line_items[0][price_data][product_data][name]':'AutomataFlow monthly service','line_items[0][quantity]':'1',
        'line_items[1][price_data][currency]':'usd','line_items[1][price_data][unit_amount]':'30000',
        'line_items[1][price_data][product_data][name]':'One-time setup','line_items[1][quantity]':'1',
      },bill.request_id);
    if(session.client_reference_id!==org || session.status!=='open') throw new ConflictException('Refresh billing status');
    const [saved]=await this.db.query(`UPDATE business_billing SET session_id=$3,status='open',checked_at=now()
      WHERE organisation_id=$1 AND request_id=$2 AND subscription_id IS NULL AND status IN ('starting','open')
      AND (session_id IS NULL OR session_id=$3) RETURNING organisation_id`,[org,bill.request_id,session.id]);
    if(!saved) throw new ConflictException('Refresh billing status');
    return hosted(session.url,'checkout.stripe.com');
  }

  async portal(org:string) {
    const [row]=await this.db.query<Bill>('SELECT customer_id FROM business_billing WHERE organisation_id=$1',[org]);
    if(!row?.customer_id) throw new ConflictException('No billing customer');
    const session=await stripe('billing_portal/sessions',{customer:row.customer_id,return_url:returnUrl()});
    return hosted(session.url,'billing.stripe.com');
  }
}
