import { Injectable } from '@nestjs/common';

const DEFAULT_TTL_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class PhoneIdempotencyStore {
  private readonly claimed = new Map<string, number>();

  claim(key: string, now = Date.now()): boolean {
    this.prune(now);

    const expiresAt = this.claimed.get(key);
    if (expiresAt && expiresAt > now) return false;

    this.claimed.set(key, now + DEFAULT_TTL_MS);
    return true;
  }

  release(key: string): void {
    this.claimed.delete(key);
  }

  private prune(now: number): void {
    for (const [key, expiresAt] of this.claimed.entries()) {
      if (expiresAt <= now) this.claimed.delete(key);
    }
  }
}
