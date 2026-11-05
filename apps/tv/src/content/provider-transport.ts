import { RefreshFailure } from './refresh.js';
import { publicHttps } from './validation.js';

/** Trusted fixture port. A future real port must dial the supplied IP directly,
 * verify TLS against url.hostname, disable proxies, redirects and decoding,
 * and abort DNS, sockets and body reads on signal. No real port is enabled here. */
export interface FixtureHttpPort {
  readonly purpose: 'test-only';
  resolve(hostname: string, signal: AbortSignal): Promise<readonly string[]>;
  get(request: {
    url: string;
    address: string;
    signal: AbortSignal;
    redirect: 'error';
    acceptEncoding: 'identity';
  }): Promise<{
    peerAddress: string;
    status: number;
    contentEncoding: string | null;
    contentLength: number;
    body: AsyncIterable<Uint8Array>;
  }>;
}

type TransportCode = 'policy' | 'destination' | 'redirect' | 'encoding' |
  'wire-limit' | 'decoded-limit' | 'incomplete' | 'timeout' | 'aborted' |
  'network' | 'authorization' | 'rate-limit' | 'http-status';

export class ProviderTransportFailure extends RefreshFailure {
  constructor(readonly code: TransportCode) {
    super(code === 'timeout' || code === 'network' || code === 'authorization' ||
      code === 'rate-limit' ? code : 'invalid-data');
  }
}

function publicIpv4(address: string): boolean {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(address)) return false;
  const octets = address.split('.').map(Number);
  if (octets.some(octet => octet > 255)) return false;
  const [a = 0, b = 0, c = 0] = octets;
  // IPv6 and special-purpose IPv4 ranges are outside the fixture contract.
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 0 || b === 168 || b === 88 && c === 99)) &&
    !(a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) &&
    !(a === 203 && b === 0 && c === 113);
}

export interface ProviderTransportPolicy {
  readonly mode: 'test-only';
  readonly origins: readonly string[];
  readonly maxWireBytes: number;
  readonly maxDecodedBytes: number;
  readonly timeoutMs: number;
}

export function createProviderTransport(port: FixtureHttpPort, policy: ProviderTransportPolicy) {
  const { maxWireBytes, maxDecodedBytes, timeoutMs } = policy;
  const bounded = (value: number, max: number) => Number.isSafeInteger(value) && value > 0 && value <= max;
  if (port.purpose !== 'test-only' || policy.mode !== 'test-only' ||
      !bounded(maxWireBytes, 2097152) || !bounded(maxDecodedBytes, 2097152) ||
      !bounded(timeoutMs, 600000) || policy.origins.length === 0 ||
      policy.origins.some(origin => !publicHttps(origin) || new URL(origin).origin !== origin)) {
    throw new ProviderTransportFailure('policy');
  }
  const origins = new Set(policy.origins);

  return async (input: string, callerSignal: AbortSignal): Promise<Uint8Array> => {
    if (!publicHttps(input) || !input.startsWith('https://') || /[\s\\?#\x00-\x1f\x7f]/.test(input)) {
      throw new ProviderTransportFailure('policy');
    }
    const url = new URL(input);
    if (input.slice(8).split('/')[0] !== url.host) {
      throw new ProviderTransportFailure('policy');
    }
    if (!origins.has(url.origin) || callerSignal.aborted) {
      throw new ProviderTransportFailure(callerSignal.aborted ? 'aborted' : 'policy');
    }

    const controller = new AbortController();
    const { signal } = controller;
    const abort = () => controller.abort(new ProviderTransportFailure('aborted'));
    callerSignal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(new ProviderTransportFailure('timeout')), timeoutMs);
    const stopped = new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }));

    async function receive(): Promise<Uint8Array> {
      const addresses = await port.resolve(url.hostname, signal);
      signal.throwIfAborted();
      const address = addresses[0];
      if (!address || addresses.length > 32 || [...addresses].some(ip => !publicIpv4(ip))) {
        throw new ProviderTransportFailure('destination');
      }
      const response = await port.get({
        url: url.href, address, signal, redirect: 'error', acceptEncoding: 'identity',
      });
      signal.throwIfAborted();
      if (response.peerAddress !== address) throw new ProviderTransportFailure('destination');
      if (response.status >= 300 && response.status < 400) throw new ProviderTransportFailure('redirect');
      if (response.status === 401 || response.status === 403) throw new ProviderTransportFailure('authorization');
      if (response.status === 429) throw new ProviderTransportFailure('rate-limit');
      if (response.status === 206) throw new ProviderTransportFailure('incomplete');
      if (response.status !== 200) throw new ProviderTransportFailure('http-status');
      // Identity is the only supported encoding. Decoded and wire body bytes
      // are identical, but both independently configured limits apply.
      if (response.contentEncoding !== null && response.contentEncoding !== 'identity') {
        throw new ProviderTransportFailure('encoding');
      }
      const length = response.contentLength;
      if (!Number.isSafeInteger(length) || length <= 0) throw new ProviderTransportFailure('incomplete');
      function checkSize(size: number): void {
        if (size > maxWireBytes) throw new ProviderTransportFailure('wire-limit');
        if (size > maxDecodedBytes) throw new ProviderTransportFailure('decoded-limit');
      }
      checkSize(length);
      const bytes = new Uint8Array(length);
      let offset = 0;
      const reader = response.body[Symbol.asyncIterator]();
      for (;;) {
        const result = await reader.next();
        signal.throwIfAborted();
        if (result.done) break;
        const chunk = result.value;
        if (!(chunk instanceof Uint8Array) || chunk.byteLength === 0) {
          throw new ProviderTransportFailure('incomplete');
        }
        const next = offset + chunk.byteLength;
        checkSize(next);
        if (next > length) throw new ProviderTransportFailure('incomplete');
        bytes.set(chunk, offset);
        offset = next;
      }
      if (offset !== length) throw new ProviderTransportFailure('incomplete');
      return bytes;
    }

    try {
      return await Promise.race([stopped, receive()]);
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      if (error instanceof ProviderTransportFailure) throw error;
      throw new ProviderTransportFailure('network');
    } finally {
      clearTimeout(timer);
      callerSignal.removeEventListener('abort', abort);
      controller.abort();
    }
  };
}
