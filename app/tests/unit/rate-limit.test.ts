import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, limited } from '../../src/lib/rate-limit.ts';

const req = (h: Record<string, string>) => new Request('http://x/', { headers: h });

test('client address is the LAST X-Forwarded-For entry (the proxy\'s own), so a spoofed left entry changes nothing', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(req({ 'x-forwarded-for': '198.51.100.9' })), '198.51.100.9');
});
test('without a proxy header everyone shares one bucket', () => { assert.equal(clientIp(req({})), 'local'); });
test('the limiter allows max requests per window and then refuses', () => {
  const k = 'unit-' + Math.random(); const r = Array.from({ length: 6 }, () => limited(k, 5, 60_000));
  assert.deepEqual(r, [false, false, false, false, false, true]);
});
