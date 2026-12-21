export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildDialTwiml(forwardTo: string, actionUrl: string, timeoutSeconds = 20): string {
  if (!/^\+[1-9]\d{7,14}$/.test(forwardTo)) {
    throw new Error('The call forwarding destination must use E.164 format');
  }

  const parsedActionUrl = new URL(actionUrl);
  if (parsedActionUrl.protocol !== 'https:' && parsedActionUrl.hostname !== 'localhost') {
    throw new Error('The Twilio dial-result callback must use HTTPS');
  }

  const timeout = Math.min(30, Math.max(10, Math.floor(timeoutSeconds)));

  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Response><Dial action="' + escapeXml(actionUrl) +
    '" method="POST" timeout="' + timeout +
    '" answerOnBridge="true">' + escapeXml(forwardTo) +
    '</Dial></Response>';
}

export function hangupTwiml(): string {
  return '<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>';
}

export function isMissedDialStatus(status?: string): boolean {
  return status === 'no-answer' || status === 'busy' || status === 'failed' || status === 'canceled';
}
