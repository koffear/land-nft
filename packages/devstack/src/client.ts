import {
  type TxRequest,
  landEscrowAbi,
  identityRegistryAbi,
  landRegistryAbi,
  reviveArgs,
  signGatewayRequest,
  vndSettlementTokenAbi,
} from '@land/chain';
import {
  http,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
  createPublicClient,
  createWalletClient,
} from 'viem';

export interface Reply<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

/** `METHOD /path/:param` as in the route table, so W07 can find which test calls which route. */
type Route = `${'GET' | 'POST' | 'PATCH' | 'DELETE'} /${string}`;

/** A browser stand-in: keeps cookies and sends the CSRF header the web app would send. */
export class ApiClient {
  constructor(
    readonly baseUrl: string,
    readonly cookies = new Map<string, string>(),
  ) {}

  private remember(headers: Headers): void {
    for (const line of headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, decodeURIComponent(value));
    }
  }

  async raw(
    method: string,
    path: string,
    init: { body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      redirect: 'manual',
      headers: {
        ...(init.body !== undefined && { 'content-type': 'application/json' }),
        ...(this.cookies.size > 0 && {
          cookie: [...this.cookies]
            .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
            .join('; '),
        }),
        ...(this.cookies.has('land_csrf') && {
          'x-csrf-token': this.cookies.get('land_csrf') ?? '',
        }),
        ...init.headers,
      },
      ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
    });
    this.remember(response.headers);
    return response;
  }

  async call<T = Record<string, unknown>>(
    route: Route,
    options: {
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ): Promise<Reply<T>> {
    const [method = 'GET', template = '/'] = route.split(' ');
    let path = template.replace(/:(\w+)/g, (_, name: string) =>
      encodeURIComponent(options.params?.[name] ?? ''),
    );
    if (options.query) path += `?${new URLSearchParams(options.query).toString()}`;
    const response = await this.raw(method, path, options);
    const text = await response.text();
    return {
      status: response.status,
      body: (response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : {}) as T,
      headers: response.headers,
    };
  }

  /** Same as call, but fails the test with the problem details when the status is not 2xx. */
  async ok<T = Record<string, unknown>>(
    route: Route,
    options: Parameters<ApiClient['call']>[1] = {},
  ): Promise<T> {
    const reply = await this.call<T>(route, options);
    if (reply.status >= 300)
      throw new Error(`${route} → ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  }
}

/** The whole VNeID round trip through mock-gateway: start, pick a sample person, callback. */
export async function login(apiUrl: string, personId: string): Promise<ApiClient> {
  const client = new ApiClient(apiUrl);
  const start = await client.raw('GET', '/auth/vneid/start');
  const authorize = new URL(start.headers.get('location') ?? '');
  const form = new URLSearchParams({
    person: personId,
    state: authorize.searchParams.get('state') ?? '',
  });
  const picked = await fetch(new URL('/vneid/authorize', authorize), {
    method: 'POST',
    body: form,
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
  const callback = new URL(picked.headers.get('location') ?? '');
  const finished = await client.raw('GET', `${callback.pathname}${callback.search}`);
  if (finished.status !== 302 || !client.cookies.has('land_session'))
    throw new Error(`Đăng nhập ${personId} thất bại: ${finished.status}`);
  return client;
}

const ABIS = {
  IdentityRegistry: identityRegistryAbi,
  LandRegistry: landRegistryAbi,
  VNDSettlementToken: vndSettlementTokenAbi,
  LandEscrow: landEscrowAbi,
} as const;

export interface Signer {
  publicClient: PublicClient;
  accounts(): Promise<Address[]>;
  signMessage(account: Address, message: string): Promise<Hex>;
  send(request: TxRequest): Promise<Hex>;
}

/** Plays the wallet: signs with the unlocked Hardhat account named in `from` and waits for the receipt. */
export function createSigner(rpcUrl: string): Signer {
  const publicClient = createPublicClient({ transport: http(rpcUrl), cacheTime: 0 });
  const walletClient = createWalletClient({ transport: http(rpcUrl) });
  return {
    publicClient,
    accounts: () => walletClient.getAddresses(),
    signMessage: (account: Address, message: string) =>
      walletClient.signMessage({ account, message }),
    async send(request: TxRequest): Promise<Hex> {
      // Widened to Abi: the function name and arguments arrive as data, checked by reviveArgs.
      const abi: Abi = ABIS[request.contract];
      const hash = await walletClient.writeContract({
        address: request.address,
        abi,
        functionName: request.functionName,
        args: reviveArgs(abi, request.functionName, request.args),
        account: request.from,
        chain: null,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success')
        throw new Error(`Giao dịch ${request.functionName} bị hoàn tác`);
      return hash;
    },
  };
}

const INDEX_POLL_MS = 150;
const INDEX_TIMEOUT_MS = 30_000;

/** Polls until `check` holds, as the web does after a signature (prompt 8.1 step 4). */
export async function eventually<T>(
  read: () => Promise<T>,
  check: (value: T) => boolean,
  label: string,
): Promise<T> {
  const deadline = Date.now() + INDEX_TIMEOUT_MS;
  for (;;) {
    const value = await read();
    if (check(value)) return value;
    if (Date.now() > deadline)
      throw new Error(`Hết thời gian chờ: ${label}: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, INDEX_POLL_MS));
  }
}

/** Signs a TxRequest and waits until the API reports it indexed. */
export async function signAndIndex(
  client: ApiClient,
  signer: Signer,
  reply: { txRequest: TxRequest },
): Promise<Hex> {
  const hash = await signer.send(reply.txRequest);
  await eventually(
    () => client.ok<{ status: string }>('GET /tx/:hash', { params: { hash } }),
    (tx) => tx.status === 'CONFIRMED',
    `tx ${reply.txRequest.functionName}`,
  );
  return hash;
}

export async function bindWallet(
  client: ApiClient,
  signer: Signer,
  address: Address,
  purpose: 'PERSONAL' | 'STAFF',
  role?: string,
): Promise<void> {
  const { message } = await client.ok<{ message: string }>('POST /auth/wallet/nonce', {
    body: { address },
  });
  const signature = await signer.signMessage(address, message);
  await client.ok('POST /auth/wallet/verify', {
    body: { message, signature, purpose, ...(role && { role }) },
  });
}

/** A one-page PDF-looking file: the API checks the first bytes, not the name. */
function pdf(label: string): string {
  return Buffer.from(`%PDF-1.4\n% Tài liệu mô phỏng: ${label}\n%%EOF\n`, 'utf8').toString('base64');
}

export async function upload(
  client: ApiClient,
  kind: string,
  label: string,
  containsPersonalData = false,
): Promise<string> {
  const { id } = await client.ok<{ id: string }>('POST /documents', {
    body: { kind, contentBase64: pdf(label), containsPersonalData },
  });
  return id;
}

/** HMAC-signed call to mock-gateway, as the API makes it. */
export async function gatewayCall(
  gatewayUrl: string,
  secret: string,
  path: string,
  body: unknown,
): Promise<Response> {
  const text = JSON.stringify(body);
  return fetch(new URL(path, gatewayUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...signGatewayRequest(secret, { method: 'POST', path, body: text }),
    },
    body: text,
  });
}
