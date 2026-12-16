import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { privateIPv4 } = createRequire(import.meta.url)('../scripts/static-server.cjs') as {
  privateIPv4: (i: Record<string, { address: string; family: string | number; internal: boolean }[]>) => { name: string; address: string }[];
};

const nic = (address: string, internal = false, family: string | number = 'IPv4') => ({ address, family, internal });

test('only private IPv4 addresses are offered for local network testing', () => {
  const found = privateIPv4({
    lo: [nic('127.0.0.1', true)],
    en0: [nic('192.168.1.23'), nic('fe80::1', false, 'IPv6')],
    wifi: [nic('10.0.0.8')],
    docker0: [nic('172.17.0.1')],
    odd: [nic('172.32.0.1'), nic('169.254.4.4'), nic('203.0.113.9'), nic('172.15.9.9')],
  });
  assert.deepEqual(found.map((a) => a.address), ['192.168.1.23', '10.0.0.8', '172.17.0.1']);
  assert.deepEqual(privateIPv4({}), []);
  assert.deepEqual(privateIPv4({ en0: [nic('192.168.0.5', false, 4)] }).map((a) => a.address), ['192.168.0.5']);
});
