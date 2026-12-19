// Explicit opt-in; never infer simulation from NODE_ENV or the hostname.
export function stagingSimulationEnabled(): boolean {
  return process.env.STAGING_SIMULATION === 'true';
}

export function assertStagingSimulationConfig(): void {
  if (!stagingSimulationEnabled()) return;
  if (process.env.PHONE_PROVIDER_MODE !== 'mock' ||
      process.env.CALENDAR_PROVIDER_MODE !== 'mock' ||
      process.env.PHONE_WEBHOOK_ALLOW_UNSIGNED !== 'false' ||
      process.env.TWILIO_AUTH_TOKEN || process.env.TWILIO_ACCOUNT_SID ||
      process.env.TWILIO_API_KEY_SID || process.env.TWILIO_API_KEY_SECRET ||
      process.env.GOOGLE_REFRESH_TOKEN) {
    throw new Error('Staging simulation requires explicit mock providers, signed-only webhooks, and no live provider credentials');
  }
}
