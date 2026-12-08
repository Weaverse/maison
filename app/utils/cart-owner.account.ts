import type { CartCustomerSubject } from "~/utils/cart-ownership";

/**
 * The session key Hydrogen's customer session keeps its data under:
 * `{ tokens?: { accessToken, refreshToken, idToken, ... }, pendingLogin? }`.
 */
const CUSTOMER_ACCOUNT_SESSION_KEY = "customerAccount";

type SessionReader = { get(key: string): unknown };

/** The customer's tokens, or `undefined` when the session holds none. */
function sessionTokens(session: SessionReader) {
  const data = session.get(CUSTOMER_ACCOUNT_SESSION_KEY);
  if (!data || typeof data !== "object" || !("tokens" in data)) {
    return;
  }
  const { tokens } = data;
  return tokens && typeof tokens === "object" ? tokens : undefined;
}

function tokenSubject(tokens: object): string | undefined {
  if (!("idToken" in tokens) || typeof tokens.idToken !== "string") {
    return;
  }

  try {
    const payload = tokens.idToken.split(".")[1];
    if (!payload) {
      return;
    }
    const parsed = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "sub" in parsed &&
      typeof parsed.sub === "string" &&
      parsed.sub.length > 0
    ) {
      return parsed.sub;
    }
  } catch {
    // A malformed token is unavailable, never a guest identity.
  }
  return;
}

/**
 * Who the cart belongs to on this request: the customer's `sub`, `null` for a
 * guest, `undefined` when the signed-in state could not be verified.
 *
 * Hydrogen's customer session clears its tokens when Shopify rejects a
 * refresh outright, and keeps them when the refresh only failed to get an
 * answer. So a session that still holds tokens but yields no access token is
 * unverified, not signed out.
 */
export async function currentCartCustomerSubject(
  customerAccount: { getAccessToken(): Promise<string | undefined> },
  session: SessionReader,
): Promise<CartCustomerSubject> {
  // A pending login alone is a guest that has not finished signing in.
  if (!sessionTokens(session)) {
    return null;
  }

  let accessToken: string | undefined;
  try {
    accessToken = await customerAccount.getAccessToken();
  } catch {
    return;
  }

  const tokens = sessionTokens(session);
  if (!tokens) {
    // The refresh was rejected and the session cleared: signed out.
    return null;
  }
  if (!accessToken) {
    return;
  }
  return tokenSubject(tokens);
}

/**
 * The signed-in customer's `sub`, read from the session as it stands — no
 * token refresh. `undefined` when the session holds no usable ID token.
 */
export function sessionCustomerSubject(
  session: SessionReader,
): string | undefined {
  const tokens = sessionTokens(session);
  return tokens ? tokenSubject(tokens) : undefined;
}

/** What the session stores for the B2B company location a buyer chose. */
export type StoredCompanyLocation = {
  companyLocationId: string;
  /** The `sub` of the customer who chose it. */
  customerSubject: string;
};

/**
 * The company location stored for `customerSubject`, or `undefined`.
 *
 * A location belongs to the customer who picked it. Stored on its own it
 * outlived their session: Hydrogen's sign-out clears only its own customer
 * data, so the next customer to sign in on the browser was priced at the
 * previous one's location. Anything stored for someone else, stored before
 * this shape (a bare id), or read with nobody signed in yields nothing.
 */
export function companyLocationFor(
  stored: unknown,
  customerSubject: string | undefined,
): string | undefined {
  if (
    !customerSubject ||
    !stored ||
    typeof stored !== "object" ||
    !("companyLocationId" in stored) ||
    !("customerSubject" in stored) ||
    typeof stored.companyLocationId !== "string" ||
    stored.customerSubject !== customerSubject
  ) {
    return;
  }
  return stored.companyLocationId;
}
