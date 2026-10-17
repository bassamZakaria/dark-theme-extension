import { UrlProtocol } from './enums';

const PRIVATE_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa', '.intranet', '.corp', '.home'];

const isPrivateIpv4 = (host: string): boolean => {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a = 0, b = 0] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
};

const isPrivateIpv6 = (host: string): boolean => {
  const address = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!address.includes(':')) return false;
  if (address === '::1' || address === '::') return true;
  const mapped = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return isPrivateIpv4(mapped[1] ?? '');
  const mappedHex = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
  if (mappedHex) {
    const high = Number.parseInt(mappedHex[1] ?? '0', 16);
    const low = Number.parseInt(mappedHex[2] ?? '0', 16);
    return isPrivateIpv4(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  }
  return /^f[cd]/.test(address) || /^fe[89ab]/.test(address);
};

export const stripFragment = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
};

export const isPrivateHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost') return true;
  if (isPrivateIpv4(host) || isPrivateIpv6(host)) return true;
  if (!host.includes('.') && !host.includes(':')) return true;
  return PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
};

export const isStylesheetFetchAllowed = (cssUrl: string, frameUrl: string | undefined): boolean => {
  let css: URL;
  let frame: URL;
  try {
    css = new URL(cssUrl);
    frame = new URL(frameUrl ?? '');
  } catch {
    return false;
  }
  if (css.protocol !== UrlProtocol.Https && css.protocol !== UrlProtocol.Http) return false;
  if (frame.protocol === UrlProtocol.Https && css.protocol !== UrlProtocol.Https) return false;
  if (css.username || css.password) return false;
  const frameIsWeb = frame.protocol === UrlProtocol.Https || frame.protocol === UrlProtocol.Http;
  return !isPrivateHost(css.hostname) || (frameIsWeb && isPrivateHost(frame.hostname));
};
