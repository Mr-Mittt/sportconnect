import { createContext, useContext } from 'react';

export interface AuthGateValue {
  /** True only inside `AnonymousGate`: a signed-out visitor reading a shared item. */
  isAnonymous: boolean;
  /** Opens the "Login required" dialog. A no-op outside `AnonymousGate`. */
  requireLogin: () => void;
  /** Wraps an action: a signed-in user's call goes straight through, a stranger's opens the dialog instead. */
  guard: <A extends unknown[]>(action: (...args: A) => void) => (...args: A) => void;
}

export const SIGNED_IN_GATE: AuthGateValue = {
  isAnonymous: false,
  requireLogin: () => undefined,
  guard: (action) => action,
};

export const AuthGateContext = createContext<AuthGateValue>(SIGNED_IN_GATE);

/**
 * CLIENT-SHARE-1: what a component asks before it does something a stranger may not. Outside an `AnonymousGate`
 * (every signed-in screen) `guard(fn)` is `fn` itself and `isAnonymous` is false, so a shared component can wrap its
 * action controls without changing anything for a signed-in user.
 */
export function useAuthGate(): AuthGateValue {
  return useContext(AuthGateContext);
}
