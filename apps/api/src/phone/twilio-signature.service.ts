import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { stagingSimulationEnabled } from './staging-simulation';
import type { Request } from 'express';

export type TwilioWebhookParams = Record<string, string | string[]>;

export function buildTwilioSignature(authToken: string, url: string, params: TwilioWebhookParams): string {
  const parameterString = Object.keys(params).sort().map((key) => {
    const value = params[key];
    const values = Array.isArray(value) ? [...value].sort() : [value];
    return key + values.join('');
  }).join('');

  return createHmac('sha1', authToken).update(url + parameterString).digest('base64');
}

export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: TwilioWebhookParams,
  signature: string,
): boolean {
  if (!signature) return false;

  const expected = Buffer.from(buildTwilioSignature(authToken, url, params), 'utf8');
  const received = Buffer.from(signature, 'utf8');

  return expected.length === received.length && timingSafeEqual(expected, received);
}

function toTwilioParams(body: unknown): TwilioWebhookParams {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return {};

  const params: TwilioWebhookParams = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      params[key] = value;
    } else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      params[key] = value as string[];
    } else {
      throw new UnauthorizedException('Unsupported Twilio webhook parameter format');
    }
  }

  return params;
}

@Injectable()
export class TwilioSignatureService {
  assertValid(request: Request, signature?: string): void {
    if (stagingSimulationEnabled()) throw new UnauthorizedException('External phone webhooks are disabled in staging simulation');
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!authToken) {
      if (process.env.NODE_ENV !== 'production' && process.env.PHONE_WEBHOOK_ALLOW_UNSIGNED === 'true') {
        return;
      }
      throw new UnauthorizedException('Twilio webhook authentication is not configured');
    }

    const configuredBaseUrl = process.env.TWILIO_WEBHOOK_BASE_URL;
    if (!configuredBaseUrl) {
      throw new ServiceUnavailableException('TWILIO_WEBHOOK_BASE_URL is required for signed webhook validation');
    }

    let baseUrl: URL;
    try {
      baseUrl = new URL(configuredBaseUrl);
    } catch {
      throw new ServiceUnavailableException('TWILIO_WEBHOOK_BASE_URL must be a valid public URL origin');
    }

    if (baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
      throw new ServiceUnavailableException('TWILIO_WEBHOOK_BASE_URL must contain only the public origin, without a path or query');
    }

    if (process.env.NODE_ENV === 'production' && baseUrl.protocol !== 'https:') {
      throw new ServiceUnavailableException('Twilio webhooks must use HTTPS in production');
    }

    if (!request.originalUrl || !request.originalUrl.startsWith('/')) {
      throw new UnauthorizedException('Invalid webhook request URL');
    }

    const canonicalUrl = configuredBaseUrl.replace(/\/+$/, '') + request.originalUrl;
    const params = toTwilioParams(request.body);

    if (!verifyTwilioSignature(authToken, canonicalUrl, params, signature ?? '')) {
      throw new UnauthorizedException('Invalid Twilio webhook signature');
    }
  }
}
