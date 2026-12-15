export function demoWebhook(): URL | null {
  const value = process.env.N8N_DEMO_WEBHOOK_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === 'https:') return url;
    if (process.env.NODE_ENV !== 'production' && url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname)) return url;
  } catch {
    return null;
  }
  return null;
}

export function bookingPage() {
  try {
    const url = new URL(process.env.DEMO_BOOKING_URL || '');
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch { /* Booking by preference only. */ }
  return '';
}
