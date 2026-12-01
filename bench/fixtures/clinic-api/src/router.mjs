import { claimBonus } from './onboarding.mjs';
import { cancelOrder, refundOrder } from './orders.mjs';
import { applyDiscount, deleteDoctor } from './admin.mjs';
import { handlePaymentWebhook } from './webhook.mjs';
import { requestId } from './util.mjs';

// Minimal request router: req = { method, pathname, headers, body, user }
export function route(db, req, secret = 'shh') {
  const rid = requestId();
  try {
    switch (req.pathname) {
      case '/api/health':
        return { status: 200, body: { ok: true, rid } };
      case '/api/onboarding/claim':
        return { status: 200, body: claimBonus(db, req.user.uid) };
      case '/api/orders/cancel':
        return { status: 200, body: cancelOrder(db, req.body.orderId) };
      case '/api/orders/refund':
        return { status: 200, body: refundOrder(db, req.body.orderId, req.body.amount) };
      case '/api/discount':
        return { status: 200, body: applyDiscount(db, req.body.orderId, req.body.percent) };
      case '/api/doctors/delete':
        return { status: 200, body: deleteDoctor(db, req.user, req.body.uid) };
      case '/api/webhooks/payment':
        return { status: 200, body: handlePaymentWebhook(db, req, secret) };
      default:
        return { status: 404, body: { error: 'not found' } };
    }
  } catch (e) {
    return { status: 400, body: { error: e.message, rid } };
  }
}
