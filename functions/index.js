import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

if (!getApps().length) initializeApp();

const db = getFirestore();
const functionOptions = { region: 'us-central1', maxInstances: 5 };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^[0-9+(). -]{7,24}$/;
const resendApiKey = defineSecret('RESEND_API_KEY');
const unsubscribeSecret = defineSecret('NEWSLETTER_UNSUBSCRIBE_SECRET');
const promotionEmailFrom = defineString('PROMOTION_EMAIL_FROM', {
  default: 'SpenFel Digital Systems <support@spenfeldigtal.com>',
});
const publicSiteUrl = defineString('PUBLIC_SITE_URL', {
  default: 'https://spenfel-digital-systems.vercel.app',
});

function cleanString(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function normalizePromoCode(value) {
  if (typeof value !== 'string') return '';
  const code = value.trim();
  if (!code || code.length > 48) return '';
  return code.toUpperCase().replace(/\s+/g, '');
}

function cleanIdentifier(value, maxLength) {
  if (typeof value !== 'string') return '';
  const identifier = value.trim();
  return identifier.length > 0 && identifier.length <= maxLength ? identifier : '';
}

function toMillis(value) {
  if (value?.toMillis) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return 0;
}

function publicPromotion(id, data) {
  return {
    id,
    title: data.title,
    description: data.description,
    terms: data.terms || '',
    paymentInstructions: data.paymentInstructions || '',
    serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds : [],
    code: data.code,
    discountType: data.discountType,
    discountValue: data.discountValue ?? null,
    startsAt: toMillis(data.startsAt),
    endsAt: toMillis(data.endsAt),
  };
}

async function findEligiblePromotion(code, serviceId) {
  const normalizedCode = normalizePromoCode(code);
  const cleanServiceId = cleanIdentifier(serviceId, 128);
  if (!normalizedCode || !cleanServiceId) {
    return { valid: false, message: 'Enter a promo code and choose a service.' };
  }

  const matches = await db.collection('promotions')
    .where('codeNormalized', '==', normalizedCode)
    .get();

  const now = Date.now();
  const eligible = matches.docs.filter((item) => {
    const promotion = item.data();
    const startsAt = toMillis(promotion.startsAt);
    const endsAt = toMillis(promotion.endsAt);
    return promotion.published === true
      && startsAt <= now
      && endsAt > now
      && Array.isArray(promotion.serviceIds)
      && promotion.serviceIds.includes(cleanServiceId);
  });

  if (eligible.length > 1) {
    return { valid: false, message: 'This code matches more than one active offer. Contact SpenFel for help.' };
  }
  if (!eligible.length) {
    return { valid: false, message: 'This code is invalid, expired, or unavailable for the selected service.' };
  }

  const item = eligible[0];
  return { valid: true, promotion: publicPromotion(item.id, item.data()) };
}

export const validatePromotion = onCall(functionOptions, async (request) => {
  const code = request.data?.code;
  const serviceId = request.data?.serviceId;
  const result = await findEligiblePromotion(code, serviceId);
  return result.valid
    ? result
    : { valid: false, message: result.message };
});

export const submitServiceEnquiry = onCall(functionOptions, async (request) => {
  const data = request.data || {};
  const name = cleanString(data.name, 120);
  const email = cleanString(data.email, 254).toLowerCase();
  const phone = cleanString(data.phone, 24);
  const organization = cleanString(data.organization, 160);
  const serviceId = cleanIdentifier(data.serviceId, 128);
  const serviceTitle = cleanString(data.serviceTitle, 160);
  const message = cleanString(data.message, 3000);
  const code = data.code;

  if (name.length < 1 || !emailPattern.test(email)) {
    throw new HttpsError('invalid-argument', 'Enter your name and a valid email address.');
  }
  if (phone && !phonePattern.test(phone)) {
    throw new HttpsError('invalid-argument', 'Enter a valid phone number.');
  }
  if (!serviceId || !serviceTitle || !code) {
    throw new HttpsError('invalid-argument', 'Choose a service and include its promo code.');
  }

  const result = await findEligiblePromotion(code, serviceId);
  if (!result.valid) {
    throw new HttpsError('failed-precondition', result.message);
  }

  const promotion = result.promotion;
  await db.collection('serviceEnquiries').add({
    name,
    email,
    phone,
    organization,
    serviceId,
    serviceTitle,
    message,
    promotionId: promotion.id,
    promotionSnapshot: {
      title: promotion.title,
      code: promotion.code,
      discountType: promotion.discountType,
      discountValue: promotion.discountValue,
      terms: promotion.terms,
    },
    status: 'new',
    createdAt: FieldValue.serverTimestamp(),
  });

  return { submitted: true, promotionTitle: promotion.title };
});

function calculateDiscount(promotion, quoteAmount) {
  if (promotion.discountType === 'percent') {
    const percentage = Number(promotion.discountValue);
    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) return null;
    return Math.min(quoteAmount, Math.round(quoteAmount * percentage / 100));
  }
  if (promotion.discountType === 'fixed') {
    const fixedAmount = Number(promotion.discountValue);
    if (!Number.isFinite(fixedAmount) || fixedAmount <= 0) return null;
    return Math.min(quoteAmount, Math.round(fixedAmount));
  }
  return null;
}

export const applyPromotionCoupon = onCall(functionOptions, async (request) => {
  const data = request.data || {};
  const name = cleanString(data.name, 120);
  const email = cleanString(data.email, 254).toLowerCase();
  const phone = cleanString(data.phone, 24);
  const serviceId = cleanIdentifier(data.serviceId, 128);
  const code = data.code;
  const paymentMethod = cleanString(data.paymentMethod, 80);
  const paymentReference = cleanString(data.paymentReference, 120);
  const quoteAmount = Number(data.quoteAmount);
  const amountPaid = Number(data.amountPaid);

  if (!name || !emailPattern.test(email)) {
    throw new HttpsError('invalid-argument', 'Enter your name and a valid email address.');
  }
  if (phone && !phonePattern.test(phone)) {
    throw new HttpsError('invalid-argument', 'Enter a valid phone number.');
  }
  if (!Number.isSafeInteger(quoteAmount) || quoteAmount < 1 || quoteAmount > 1_000_000_000) {
    throw new HttpsError('invalid-argument', 'Enter the agreed service quote in whole MWK.');
  }
  if (!Number.isSafeInteger(amountPaid) || amountPaid < 1 || amountPaid > 1_000_000_000) {
    throw new HttpsError('invalid-argument', 'Enter the amount sent by Mobile Money in whole MWK.');
  }
  if (!paymentMethod || !paymentReference) {
    throw new HttpsError('invalid-argument', 'Enter the Mobile Money provider and transaction reference.');
  }

  const result = await findEligiblePromotion(code, serviceId);
  if (!result.valid) throw new HttpsError('failed-precondition', result.message);
  const promotion = result.promotion;
  const discountAmount = calculateDiscount(promotion, quoteAmount);
  if (discountAmount === null) {
    throw new HttpsError('failed-precondition', 'This custom offer needs a quote from our team and cannot be calculated by the coupon form.');
  }

  const serviceSnapshot = await db.collection('services').doc(serviceId).get();
  const serviceTitle = cleanString(serviceSnapshot.data()?.title, 160) || serviceId;
  const applicationId = createHash('sha256').update(`${promotion.id}:${email}`).digest('hex');
  const applicationRef = db.collection('couponApplications').doc(applicationId);
  const application = {
    promotionId: promotion.id,
    promotionTitle: promotion.title,
    code: promotion.code,
    email,
    name,
    phone,
    serviceId,
    serviceTitle,
    discountType: promotion.discountType,
    discountValue: promotion.discountValue,
    quoteAmount,
    discountAmount,
    expectedAmount: quoteAmount - discountAmount,
    paymentMethod,
    paymentReference,
    amountPaid,
    status: 'payment_submitted',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  let resubmitted = false;
  try {
    resubmitted = await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(applicationRef);
      if (existing.exists) {
        const previous = existing.data();
        if (previous.status !== 'rejected') {
          throw new HttpsError('already-exists', 'This offer has already been applied using this email address. Each buyer email can use a promotion once.');
        }
        const { createdAt, ...applicationUpdate } = application;
        transaction.update(applicationRef, {
          ...applicationUpdate,
          attempts: FieldValue.arrayUnion({
            status: previous.status,
            paymentMethod: previous.paymentMethod || '',
            paymentReference: previous.paymentReference || '',
            amountPaid: previous.amountPaid ?? null,
            adminNotes: previous.adminNotes || '',
            reviewedAt: previous.reviewedAt || null,
            recordedAt: new Date(),
          }),
          reviewedAmount: FieldValue.delete(),
          reviewedAt: FieldValue.delete(),
          reviewedBy: FieldValue.delete(),
          adminNotes: '',
        });
        return true;
      }
      transaction.create(applicationRef, application);
      return false;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'The coupon application could not be saved. Please try again.');
  }

  return {
    submitted: true,
    resubmitted,
    promotionTitle: promotion.title,
    discountAmount,
    expectedAmount: quoteAmount - discountAmount,
  };
});

export const unsubscribeNewsletter = onCall({ ...functionOptions, secrets: [unsubscribeSecret] }, async (request) => {
  const subscriptionId = cleanIdentifier(request.data?.subscriptionId, 160);
  const suppliedToken = cleanString(request.data?.token, 128);
  const secret = unsubscribeSecret.value();
  if (!secret) throw new HttpsError('failed-precondition', 'Newsletter unsubscribe is not configured.');
  if (!verifyUnsubscribeToken(subscriptionId, suppliedToken, secret)) {
    throw new HttpsError('permission-denied', 'This unsubscribe link is invalid or has expired.');
  }

  const subscriptionRef = db.collection('subscriptions').doc(subscriptionId);
  const subscription = await subscriptionRef.get();
  if (!subscription.exists) throw new HttpsError('not-found', 'This newsletter subscription was not found.');
  await unsubscribeEmail(subscription.data().email);
  return { unsubscribed: true };
});

function verifyUnsubscribeToken(subscriptionId, suppliedToken, secret) {
  if (!subscriptionId || !/^[a-f0-9]{64}$/i.test(suppliedToken)) return false;
  const expectedBuffer = Buffer.from(createHmac('sha256', secret).update(subscriptionId).digest('hex'));
  const suppliedBuffer = Buffer.from(suppliedToken);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

async function unsubscribeEmail(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const subscriptions = await db.collection('subscriptions').get();
  const matching = subscriptions.docs.filter((item) => String(item.data().email || '').trim().toLowerCase() === normalizedEmail);
  for (let offset = 0; offset < matching.length; offset += 400) {
    const batch = db.batch();
    matching.slice(offset, offset + 400).forEach((item) => {
      batch.update(item.ref, { unsubscribedAt: FieldValue.serverTimestamp() });
    });
    await batch.commit();
  }
}

export const unsubscribeNewsletterLink = onRequest({
  ...functionOptions,
  secrets: [unsubscribeSecret],
}, async (request, response) => {
  if (!['GET', 'POST'].includes(request.method)) {
    response.set('Allow', 'GET, POST').status(405).send('Method not allowed.');
    return;
  }
  const subscriptionId = cleanIdentifier(String(request.query.subscriptionId || request.body?.subscriptionId || ''), 160);
  const token = cleanString(String(request.query.token || request.body?.token || ''), 128);
  const secret = unsubscribeSecret.value();
  if (!secret || !verifyUnsubscribeToken(subscriptionId, token, secret)) {
    response.status(400).type('text/plain').send('This unsubscribe link is invalid or expired.');
    return;
  }
  if (request.method === 'GET') {
    const action = `?subscriptionId=${encodeURIComponent(subscriptionId)}&token=${encodeURIComponent(token)}`;
    response.status(200).type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Newsletter preferences · SpenFel Digital Systems</title><body style="font:16px/1.6 Arial,sans-serif;max-width:620px;margin:12vh auto;padding:24px;color:#12253f"><h1>Manage your updates</h1><p>Confirm that you want to stop receiving SpenFel newsletter and deal announcement emails.</p><form method="post" action="${action}"><button style="padding:12px 18px;border:0;border-radius:6px;background:#087b40;color:#fff;font-weight:bold;cursor:pointer" type="submit">Unsubscribe me</button></form></body></html>`);
    return;
  }
  const subscriptionRef = db.collection('subscriptions').doc(subscriptionId);
  const subscription = await subscriptionRef.get();
  if (!subscription.exists) {
    response.status(404).type('text/plain').send('This subscription was not found.');
    return;
  }
  await unsubscribeEmail(subscription.data().email);
  response.status(200).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed · SpenFel Digital Systems</title><body style="font:16px/1.6 Arial,sans-serif;max-width:620px;margin:12vh auto;padding:24px;color:#12253f"><h1>You are unsubscribed.</h1><p>This email address has been removed from future SpenFel newsletter and deal announcement emails.</p></body></html>');
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function formatDiscount(promotion) {
  if (promotion.discountType === 'percent') return `${promotion.discountValue}% off`;
  if (promotion.discountType === 'fixed') return `MWK ${Number(promotion.discountValue).toLocaleString()} off`;
  return 'A special offer';
}

async function setPromotionBroadcastStatus(promotionId, status, extra = {}) {
  await db.collection('promotions').doc(promotionId).update({
    announcementStatus: status,
    announcementUpdatedAt: FieldValue.serverTimestamp(),
    ...extra,
  });
}

async function resendBatch(apiKey, emails, idempotencyKey) {
  const response = await fetch('https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(emails),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || body.error?.message || `Email provider returned ${response.status}.`);
  }
}

export const broadcastPublishedPromotion = onDocumentWritten({
  ...functionOptions,
  document: 'promotions/{promotionId}',
  secrets: [resendApiKey, unsubscribeSecret],
  retry: true,
}, async (event) => {
  const before = event.data?.before.exists ? event.data.before.data() : null;
  const after = event.data?.after.exists ? event.data.after.data() : null;
  if (!after || after.published !== true) return;
  const newlyPublished = before?.published !== true;
  const requestedRetry = toMillis(after.announcementRetryAt) > toMillis(before?.announcementRetryAt);
  if (!newlyPublished && !requestedRetry) return;

  const promotionId = event.params.promotionId;
  const broadcastRef = db.collection('promotionBroadcasts').doc(promotionId);
  const currentBroadcast = await broadcastRef.get();
  if (currentBroadcast.data()?.status === 'sent') return;

  const apiKey = resendApiKey.value();
  const tokenSecret = unsubscribeSecret.value();
  if (!apiKey || !tokenSecret) {
    await setPromotionBroadcastStatus(promotionId, 'setup_required', {
      announcementError: 'Subscriber email configuration is required.',
    });
    await broadcastRef.set({
      status: 'setup_required',
      error: 'Configure RESEND_API_KEY and NEWSLETTER_UNSUBSCRIBE_SECRET to send subscriber emails.',
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return;
  }

  await broadcastRef.set({ status: 'sending', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await setPromotionBroadcastStatus(promotionId, 'sending', { announcementError: '' });

  try {
    const title = cleanString(after.title, 120) || 'A new SpenFel service offer';
    const description = cleanString(after.description, 1200);
    const code = cleanString(after.code, 48);
    const offer = formatDiscount(after);
    const siteUrl = publicSiteUrl.value().replace(/\/+$/, '');
    const from = promotionEmailFrom.value();
    const subscriptions = await db.collection('subscriptions').orderBy('__name__').get();
    const recipientByEmail = new Map();
    subscriptions.docs.filter((item) => {
      const subscriber = item.data();
      return !subscriber.unsubscribedAt && emailPattern.test(String(subscriber.email || ''));
    }).forEach((item) => {
      const email = String(item.data().email).trim().toLowerCase();
      if (!recipientByEmail.has(email)) recipientByEmail.set(email, item);
    });
    const recipients = Array.from(recipientByEmail.values());
    const startDate = toMillis(after.startsAt) ? new Date(toMillis(after.startsAt)).toLocaleDateString('en-MW') : '';
    const endDate = toMillis(after.endsAt) ? new Date(toMillis(after.endsAt)).toLocaleDateString('en-MW') : '';

    for (let offset = 0; offset < recipients.length; offset += 100) {
      const batch = recipients.slice(offset, offset + 100).map((subscriberDoc) => {
        const subscriber = subscriberDoc.data();
        const token = createHmac('sha256', tokenSecret).update(subscriberDoc.id).digest('hex');
        const unsubscribeUrl = `${siteUrl}/newsletter/unsubscribe?subscriptionId=${encodeURIComponent(subscriberDoc.id)}&token=${token}`;
        const projectId = getApps()[0]?.options?.projectId || process.env.GCLOUD_PROJECT;
        const oneClickUnsubscribeUrl = `https://us-central1-${projectId}.cloudfunctions.net/unsubscribeNewsletterLink?subscriptionId=${encodeURIComponent(subscriberDoc.id)}&token=${token}`;
        const safeTitle = escapeHtml(title);
        const safeDescription = escapeHtml(description);
        const safeCode = escapeHtml(code);
        const safeOffer = escapeHtml(offer);
        const safeUnsubscribeUrl = escapeHtml(unsubscribeUrl);
        return {
          from,
          to: [subscriber.email],
          subject: `New SpenFel service offer: ${title}`,
          html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;color:#12253f"><p style="color:#078b45;font-weight:bold;letter-spacing:.12em">SPENFEL DIGITAL SYSTEMS · SERVICE OFFER</p><h1>${safeTitle}</h1><p>${safeDescription}</p><p style="font-size:20px;font-weight:bold">${safeOffer}</p><p>Use code <strong style="font-family:monospace;letter-spacing:.08em">${safeCode}</strong> when you apply for an eligible service. Terms and service eligibility apply.</p><p>${startDate ? `Available from ${escapeHtml(startDate)}. ` : ''}${endDate ? `Offer ends ${escapeHtml(endDate)}.` : ''}</p><p><a href="${escapeHtml(siteUrl)}/deals">View this offer and apply</a></p><hr><p style="font-size:12px;color:#687788">You received this because you subscribed to SpenFel updates. <a href="${safeUnsubscribeUrl}">Unsubscribe</a>.</p></div>`,
          text: `${title}\n\n${description}\n\n${offer}. Use code ${code} on eligible services.\n\nView and apply: ${siteUrl}/deals\n\nUnsubscribe: ${unsubscribeUrl}`,
          headers: {
            'List-Unsubscribe': `<${oneClickUnsubscribeUrl}>, <mailto:support@spenfeldigtal.com>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        };
      });
      await resendBatch(apiKey, batch, `promotion/${promotionId}/batch/${offset / 100}`);
    }

    await broadcastRef.set({
      status: 'sent',
      recipientCount: recipients.length,
      sentAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      error: '',
    }, { merge: true });
    await setPromotionBroadcastStatus(promotionId, 'sent', {
      announcementRecipientCount: recipients.length,
      announcementSentAt: FieldValue.serverTimestamp(),
      announcementError: '',
    });
  } catch (error) {
    const message = cleanString(error?.message, 500) || 'Email broadcast failed.';
    await broadcastRef.set({ status: 'failed', error: message, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    await setPromotionBroadcastStatus(promotionId, 'failed', { announcementError: 'Subscriber email delivery failed.' });
    throw error;
  }
});

export const unpublishExpiredPromotions = onSchedule({
  schedule: 'every 15 minutes',
  timeZone: 'Africa/Blantyre',
  ...functionOptions,
}, async () => {
  const now = Date.now();
  const published = await db.collection('promotions').where('published', '==', true).get();
  const expired = published.docs.filter((item) => {
    const endsAt = toMillis(item.data().endsAt);
    return endsAt > 0 && endsAt <= now;
  });
  for (let offset = 0; offset < expired.length; offset += 400) {
    const batch = db.batch();
    expired.slice(offset, offset + 400).forEach((item) => {
      batch.update(item.ref, {
        published: false,
        expiredAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
  }
});
