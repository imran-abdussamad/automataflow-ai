# AutomataFlow AI roofing landing page

The public Next.js home page at `/` is positioned for roofing contractors, with the primary message:

> A missed call shouldn't become a missed job.

It explains the missed-call SMS workflow, lead qualification, emergency escalation, SMS inspection booking, proposed pricing, FAQs, and early-access pilot.

## Demo request form

The form posts to the same-origin route:

`POST /api/demo-request`

The route validates the submitted name, roofing business, email address, and consent, applies a simple honeypot check, then forwards the request to the configured n8n webhook. The n8n URL and optional bearer secret are server-only environment variables:

- `N8N_DEMO_WEBHOOK_URL` — HTTPS production webhook URL for the n8n demo-intake workflow.
- `N8N_DEMO_WEBHOOK_SECRET` — optional bearer token that n8n should validate.

Leave these variables unset until the n8n workflow is deployed and tested. When the webhook is not configured, the form deliberately returns a clear unavailable message; it does not falsely report that a demo request was received.

The webhook receives `name`, `businessName`, `email`, `phone`, `consent`, `source`, and `submittedAt`. Configure the n8n workflow to validate the bearer token (when enabled), notify the sales inbox, and persist the request in an approved system.

## Launch readiness notes

- The page is an early-access/pilot landing page, not a claim that the live service is generally available.
- Pricing is shown as proposed standard pricing: $297/month plus a $300 one-time setup fee. Confirm final terms and third-party phone/SMS charges before accepting a customer.
- The under-60-second response is described as a target, not a guaranteed SLA. Verify end-to-end timing with the live phone provider before making a stronger claim.
- Emergency alerts are described as a prompt for human follow-up, not an emergency response service.
- Add a privacy policy, terms, verified business contact details, and appropriate anti-spam/rate-limiting controls before publicly advertising the page at scale.

## Visual design

The public homepage uses an original, Cunda-inspired SaaS visual direction: clean editorial typography, a restrained forest-green/mint palette, generous spacing, structured product mockups, feature cards, and subtle hover/reveal motion. It does not reuse Cunda's source code, assets, logos, or proprietary components.

The hero and dashboard panels are illustrative UI mockups, not screenshots of live customer data. No customer logos, testimonials, performance statistics, or unverified integrations are presented as proof.

The marketing page is mobile-responsive and respects `prefers-reduced-motion`. The existing operator dashboard routes and demo-request form/API integration are retained.
