import type { WritableCustomerSessionManager } from "@shopify/hydrogen/customer-account";
import {
  createCookieSessionStorage,
  type Session,
  type SessionStorage,
} from "react-router";

/**
 * The signed cookie session.
 *
 * It implements Hydrogen's session-manager contract, which the Customer
 * Account handlers read and write, on top of React Router's cookie storage.
 * It also keeps the classic `get`/`set`/`unset` accessors the theme's own
 * code uses. The cookie is signed, not encrypted.
 *
 * `server.ts` commits it once per response and only when something changed,
 * so an anonymous page never gets a `Set-Cookie` that would make it
 * uncacheable.
 */
export class AppSession implements WritableCustomerSessionManager {
  isPending = false;
  readonly #storage: SessionStorage;
  readonly #session: Session;
  readonly #origin: string;

  constructor(storage: SessionStorage, session: Session, origin: string) {
    this.#storage = storage;
    this.#session = session;
    this.#origin = origin;
  }

  static async init(request: Request, secrets: string[]) {
    const { origin, protocol } = new URL(request.url);
    const storage = createCookieSessionStorage({
      cookie: {
        name: "session",
        httpOnly: true,
        path: "/",
        sameSite: "lax",
        // Customer Account OAuth only runs over HTTPS; plain-HTTP local dev
        // still needs a readable cookie for the rest of the session.
        secure: protocol === "https:",
        secrets,
      },
    });
    const session = await storage
      .getSession(request.headers.get("Cookie"))
      .catch(() => storage.getSession());

    return new AppSession(storage, session, origin);
  }

  // Hydrogen's session-manager contract.

  getSessionOrigin() {
    return this.#origin;
  }

  getSessionItem(key: string): unknown {
    return this.#session.get(key);
  }

  setSessionItem(key: string, value: unknown) {
    this.isPending = true;
    this.#session.set(key, value);
  }

  removeSessionItem(key: string) {
    this.isPending = true;
    this.#session.unset(key);
  }

  // The theme's own accessors.

  has(key: string) {
    return this.#session.has(key);
  }

  get(key: string): unknown {
    return this.#session.get(key);
  }

  set(key: string, value: unknown) {
    this.setSessionItem(key, value);
  }

  unset(key: string) {
    this.removeSessionItem(key);
  }

  /** The `Set-Cookie` header for this response, when the session changed. */
  async commit() {
    if (!this.isPending) {
      return;
    }
    this.isPending = false;
    return { "Set-Cookie": await this.#storage.commitSession(this.#session) };
  }
}
