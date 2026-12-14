import { demoWebhook } from '../../demo-config';

function clean(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export async function POST(request: Request) {
  let input: Record<string, unknown>;
  try {
    input = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ message: 'Please check the form and try again.' }, { status: 400 });
  }

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return Response.json({ message: 'Please check the form and try again.' }, { status: 400 });
  }

  // Honeypot: silently accept bot submissions without forwarding them.
  if (clean(input.website, 200)) {
    return Response.json({ message: 'Your request has been received.' });
  }

  const name = clean(input.name, 100);
  const businessName = clean(input.businessName, 120);
  const email = clean(input.email, 255).toLowerCase();
  const phone = clean(input.phone, 40);
  const consent = input.consent === true;

  if (!name || !businessName || !email || !consent) {
    return Response.json({ message: 'Please complete the required fields and consent checkbox.' }, { status: 400 });
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ message: 'Please enter a valid email address.' }, { status: 400 });
  }

  const webhook = demoWebhook();
  if (!webhook) {
    return Response.json({ message: 'Demo requests are temporarily unavailable. Please try again later.' }, { status: 503 });
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const secret = process.env.N8N_DEMO_WEBHOOK_SECRET?.trim();
    if (secret) headers.Authorization = 'Bearer ' + secret;

    const response = await fetch(webhook.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        businessName,
        email,
        phone,
        consent,
        source: 'automataflow-ai-landing-page',
        submittedAt: new Date().toISOString(),
      }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return Response.json({ message: 'We could not submit your request right now. Please try again shortly.' }, { status: 502 });
    }

    return Response.json({ message: 'Your request has been received.' });
  } catch {
    return Response.json({ message: 'We could not reach the demo request service. Please try again shortly.' }, { status: 502 });
  }
}
