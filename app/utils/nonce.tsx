import { createContext, useContext } from "react";

/**
 * The document's CSP nonce, for the scripts React renders.
 *
 * Classic Hydrogen shipped `NonceProvider` and `useNonce`; Hydrogen 2026.10
 * leaves the React side of the nonce to the app. `entry.server.tsx` provides
 * the nonce of the policy it builds for each document. In the browser there is
 * no provider and `useNonce()` is `undefined`, as it was with classic
 * Hydrogen's provider, which was also only rendered on the server.
 */
const NonceContext = createContext<string | undefined>(undefined);

export const NonceProvider = NonceContext.Provider;

export function useNonce() {
  return useContext(NonceContext);
}
