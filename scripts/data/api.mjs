// The public API of the gateway, as one signed-in person.
import { setTimeout as sleep } from 'node:timers/promises';

const TRIES = 8;

export class ApiFailure extends Error {
  constructor(method, path, status, body) {
    const details = (Array.isArray(body?.details) ? body.details : [])
      .map(
        (item) =>
          `\n    - ${item.code ?? item.field}: ${item.message ?? item.messages?.join('; ')}`,
      )
      .join('');
    super(`${method} ${path} → ${status} ${body?.message ?? ''}${details}`);
    this.status = status;
  }
}

export class Api {
  #token = null;

  constructor(base, email, password) {
    this.base = base;
    this.email = email;
    this.password = password;
  }

  async signIn() {
    this.#token = null;
    const { data } = await this.call('POST', '/auth/login', {
      email: this.email,
      password: this.password,
    });
    this.#token = data.accessToken;
    return data;
  }

  async call(method, path, body, attempt = 1) {
    const response = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(this.#token && { Authorization: `Bearer ${this.#token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch((error) => {
      throw new Error(
        `Không gọi được ${this.base} (${error.cause?.code ?? error.message}). Chạy lại được, phần đã nạp sẽ được bỏ qua.`,
      );
    });
    // The gateway allows 120 calls a minute for each route. A refused call did nothing.
    if (response.status === 429 && attempt < TRIES) {
      const wait = Number(response.headers.get('retry-after')) || 15;
      await sleep((wait + 1) * 1000);
      return this.call(method, path, body, attempt + 1);
    }
    if (response.status === 401 && this.#token && attempt === 1) {
      await this.signIn();
      return this.call(method, path, body, attempt + 1);
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok)
      throw new ApiFailure(method, path, response.status, payload);
    return payload;
  }

  async get(path) {
    return (await this.call('GET', path)).data;
  }

  /** Every row of a list that has pages. */
  async all(path, query = {}) {
    const found = [];
    for (let page = 1; ; page += 1) {
      const payload = await this.call(
        'GET',
        `${path}?${new URLSearchParams({ ...query, page: String(page), limit: '100' })}`,
      );
      const rows = Array.isArray(payload.data)
        ? payload.data
        : payload.data.items;
      const meta = payload.meta ?? payload.data.meta;
      found.push(...rows);
      if (!meta || meta.page * meta.limit >= meta.total) return found;
    }
  }

  /** Uploads one file and gives its asset id. */
  async upload({ name, bytes, mimeType, assetType, isPrivate }) {
    const { data } = await this.call('POST', '/assets/uploads', {
      assetType,
      fileName: name,
      mimeType,
      sizeBytes: bytes.length,
      isPrivate,
    });
    const put = await fetch(data.uploadUrl, {
      method: data.method ?? 'PUT',
      headers: data.headers,
      body: bytes,
    }).catch((error) => ({
      ok: false,
      status: error.cause?.code ?? error.message,
    }));
    if (!put.ok) throw new Error(`Kho tệp không nhận ${name} (${put.status})`);
    return data.assetId;
  }
}
