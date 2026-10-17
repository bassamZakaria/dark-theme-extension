import { describe, expect, it } from 'vitest';
import { isPrivateHost, isStylesheetFetchAllowed, stripFragment } from '../src/shared/network';

describe('isPrivateHost', () => {
  it('catches IPv4-mapped and NAT64 addresses in normalized URL form', () => {
    expect(isStylesheetFetchAllowed('http://[::ffff:127.0.0.1]/a.css', 'http://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('http://[::ffff:192.168.0.1]/a.css', 'http://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('http://[64:ff9b::10.0.0.1]/a.css', 'http://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('http://[::ffff:8.8.8.8]/a.css', 'http://example.com/')).toBe(true);
  });

  it.each(['localhost', 'app.localhost', '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '[::1]', '[fd00::1]', '[fe80::1]', '[::ffff:192.168.0.1]', 'router', 'nas.local', 'wiki.corp', 'printer.lan'])(
    '%s is private',
    (host) => expect(isPrivateHost(host)).toBe(true),
  );

  it.each(['cdn.jsdelivr.net', 'github.githubassets.com', '8.8.8.8', '172.32.0.1', '[2606:4700::1]'])('%s is public', (host) =>
    expect(isPrivateHost(host)).toBe(false),
  );
});

describe('isStylesheetFetchAllowed', () => {
  it('allows public stylesheets for public pages', () => {
    expect(isStylesheetFetchAllowed('https://cdn.example.com/a.css', 'https://example.com/')).toBe(true);
  });

  it('blocks private-network stylesheets for public pages', () => {
    expect(isStylesheetFetchAllowed('http://192.168.1.1/a.css', 'http://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('https://localhost:8443/a.css', 'https://example.com/')).toBe(false);
  });

  it('allows private stylesheets when the page itself is on a private network', () => {
    expect(isStylesheetFetchAllowed('http://127.0.0.1:8702/a.css', 'http://127.0.0.1:8701/')).toBe(true);
  });

  it('treats frames without a web origin as public', () => {
    expect(isStylesheetFetchAllowed('http://localhost:8712/a.css', 'about:blank')).toBe(false);
    expect(isStylesheetFetchAllowed('http://localhost:8712/a.css', 'null')).toBe(false);
    expect(isStylesheetFetchAllowed('https://cdn.example.com/a.css', 'about:blank')).toBe(true);
  });

  it('blocks mixed content, credentials and non-http schemes', () => {
    expect(isStylesheetFetchAllowed('http://cdn.example.com/a.css', 'https://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('https://u:p@cdn.example.com/a.css', 'https://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('file:///etc/a.css', 'https://example.com/')).toBe(false);
    expect(isStylesheetFetchAllowed('https://cdn.example.com/a.css', undefined)).toBe(false);
  });
});

describe('stripFragment', () => {
  it('removes fragments so blocked-URL lookups match the reported URL', () => {
    expect(stripFragment('https://evil.example/x.css#a')).toBe('https://evil.example/x.css');
    expect(stripFragment('https://cdn.example/a.css?v=1')).toBe('https://cdn.example/a.css?v=1');
    expect(stripFragment('not a url')).toBeNull();
  });
});
