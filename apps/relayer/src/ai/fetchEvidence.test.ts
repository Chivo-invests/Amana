import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchEvidence, githubApiUrl, htmlToText, isPublicAddress } from './fetchEvidence.js';

test('private and special addresses are refused', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::a00:1']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  for (const ip of ['8.8.8.8', '140.82.121.3', '2606:4700:4700::1111']) {
    assert.equal(isPublicAddress(ip), true, ip);
  }
});

test('internal links are never fetched', async () => {
  const links = ['http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/',
    'http://169.254.169.254/latest/meta-data', 'file:///etc/passwd'];
  for (const link of links) {
    const [result] = await fetchEvidence([link]);
    assert.equal(result.ok, false, link);
    assert.match(result.error!, /not_public|not_allowed/, link);
  }
});

test('html is reduced to text', () => {
  assert.equal(htmlToText('<style>a{}</style><h1>Hi &amp; bye</h1><script>x()</script><p>Done</p>'), 'Hi & bye\nDone');
});

test('github links use the API', () => {
  assert.match(githubApiUrl(new URL('https://github.com/a/b'))!.url, /repos\/a\/b\/readme$/);
  assert.match(githubApiUrl(new URL('https://github.com/a/b/pull/3'))!.url, /repos\/a\/b\/pulls\/3$/);
});
