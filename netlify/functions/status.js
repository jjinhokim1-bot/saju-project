import { getStore } from '@netlify/blobs';

const DAILY_LIMIT = 100;

function todayKeyKST() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

export default async () => {
  try {
    const store = getStore('saju-quota');
    const used = parseInt((await store.get(todayKeyKST())) || '0', 10);
    const remaining = Math.max(0, DAILY_LIMIT - used);
    return new Response(JSON.stringify({ used, remaining, limit: DAILY_LIMIT }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ used: 0, remaining: DAILY_LIMIT, limit: DAILY_LIMIT }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
