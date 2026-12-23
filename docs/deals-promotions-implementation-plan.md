# Deals, Coupons, and Subscriber Announcements

## Design direction

`7829495.jpg` is the closest visual reference for SpenFel: a dark navy split hero with a clear offer hierarchy. Its retail photo and Cyber Monday copy should not be reused. `7923194.jpg` gives the Deals label strong visibility but leans on retail shopping imagery and a large unsubstantiated discount. `9646508.jpg` uses strong contrast and urgency, but its Black Friday theme, fixed discount, countdown, and shopping imagery are seasonal retail cues.

The `/deals` page keeps the navy hero and a service-offer card grid. Cards use a restrained green accent, show the code and expiry, and open an accessible application modal. The modal behavior is explicit: visitors open a deal and apply it, rather than receiving another automatic popup on top of the newsletter popup.

## Implemented flow

1. Admins create and publish service promotions in the existing admin workspace. The repository contains a function-based newsletter broadcaster, but it cannot run on the project's current Spark plan. Automatic subscriber announcements require a deployed backend.
2. The buyer's browser reads published promotions from Firestore. Firestore rules recheck publication status, dates, code, service eligibility, and discount terms when the application is written.
3. The buyer enters their email, service, agreed quote in whole MWK, Mobile Money provider, transferred amount, and transaction reference.
4. The browser writes a `couponApplications` record directly to Firestore. Rules recalculate and validate the discount, then require the document ID to be the promotion ID plus the lower-case email. That deterministic key permits only one application per promotion and submitted email, including concurrent submissions.
5. An admin opens **Coupon applications**, compares the service quote, expected discounted amount, and Mobile Money reference with the payment record, then saves a verified or rejected decision, confirmed amount, and notes.

This is a manual payment workflow. The site does not charge a wallet, receive a payment callback, or confirm payment automatically. Custom-price promotions remain available for quote discussion but cannot be calculated by the application form.

Admins can put offer-specific Mobile Money destination instructions in the promotion editor. If no instructions are entered, the application modal tells visitors to contact the team before transferring funds; no payment number is invented by the website.

## Subscriber email setup

The repository contains a Firebase Function that sends deal announcements through Resend's batch email API. Firebase Functions cannot be deployed while the project is on the Spark plan, so publication-triggered subscriber email is unavailable until a backend is deployed. If the project later moves to a supported backend, configure these values:

- Secret `RESEND_API_KEY`: a Resend sending key.
- Secret `NEWSLETTER_UNSUBSCRIBE_SECRET`: a long random value used to sign subscriber-specific unsubscribe links.
- Parameter `PROMOTION_EMAIL_FROM`: a sender address on a domain verified with Resend.
- Parameter `PUBLIC_SITE_URL`: the canonical public site URL; it defaults to the current Vercel site URL.

Set the two secrets with `firebase functions:secrets:set RESEND_API_KEY` and `firebase functions:secrets:set NEWSLETTER_UNSUBSCRIBE_SECRET`. Set the sender and site parameters when prompted by Firebase during deployment or through the Functions `.env` configuration. Then deploy the Functions and Firestore rules. Until the secrets are configured, promotions show a `setup_required` email status and no messages are sent.

Each announcement includes the deal link and a subscriber-specific unsubscribe link. Unsubscribed records are skipped on future sends. Announcement status and recipient count are recorded for admin visibility. Resend batches contain at most 100 individual messages and use idempotency keys to avoid duplicate batch sends during retries. The email includes both a visible unsubscribe link and one-click unsubscribe headers.

## Data and access

- `promotions`: admin-managed offers; public reads are limited to published offers.
- `couponApplications`: buyer email, service, quote, discount snapshot, payment details, and admin review. Public clients cannot read applications. Firestore rules validate and allow one create per promotion and normalized submitted email; only a rejected application can be resubmitted. Admins can review all records.
- `promotionBroadcasts`: server-side send status, available to admins only.
- `subscriptions`: existing newsletter subscribers. `unsubscribedAt` excludes a record from subsequent announcements.

The one-use rule is scoped to a promotion and the lower-case email supplied in the form. The form does not verify email ownership, so this prevents duplicate submissions for the same entered address but does not prove that the buyer controls that address. A pending or verified application blocks another application. If an admin rejects a payment, the same application record can be corrected and resubmitted. A verified use cannot be repeated.

## Expiry behavior

Expired promotions are hidden from the public Deals page and Firestore rules reject coupon applications after `endsAt`, even if the publish switch remains on. A scheduled Function in the repository can change expired offers to unpublished, but it cannot run on the current Spark plan. Admins can unpublish an offer at any time from the admin workspace.
