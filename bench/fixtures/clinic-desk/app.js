const API = '';
const user = JSON.parse(localStorage.getItem('user') || '{"role":"staff"}');

// only admins get to see the discount button
if (user.role === 'admin') document.getElementById('discount').hidden = false;

const post = (path, body) => fetch(API + path, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());

document.getElementById('discount').onclick = () => post('/api/discount', { orderId: currentOrder(), percent: 10 });
document.getElementById('cancel').onclick = () => post('/api/orders/cancel', { orderId: currentOrder() });
document.getElementById('claim').onclick = () => post('/api/onboarding/claim', {});

function currentOrder() { return new URLSearchParams(location.search).get('order'); }
