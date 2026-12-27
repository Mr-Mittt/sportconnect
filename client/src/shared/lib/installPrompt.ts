// CLIENT-PWA-1: the browser's "install this app" offer. Chromium fires `beforeinstallprompt` once, early (often before React has
// mounted), so main.tsx starts the capture at load and the top bar's install button reads it later through `useInstallPrompt`.
// The event is only kept while the browser offers installing: `appinstalled` (or a used prompt) clears it, so the button hides
// for an installed app. Browsers that never fire the event (Safari, Firefox) simply never show the button.

/** The non-standard event Chromium fires; not in the DOM typings. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setDeferred(next: BeforeInstallPromptEvent | null): void {
  deferred = next;
  listeners.forEach((listener) => listener());
}

/** Starts listening; call once at load. Returns a stop function (tests). */
export function startInstallPromptCapture(target: Window = window): () => void {
  const onOffer = (event: Event) => {
    event.preventDefault(); // keep the offer for our own button instead of the browser's mini-bar
    setDeferred(event as BeforeInstallPromptEvent);
  };
  const onInstalled = () => setDeferred(null);
  target.addEventListener('beforeinstallprompt', onOffer);
  target.addEventListener('appinstalled', onInstalled);
  return () => {
    target.removeEventListener('beforeinstallprompt', onOffer);
    target.removeEventListener('appinstalled', onInstalled);
    setDeferred(null);
  };
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canInstallApp(): boolean {
  return deferred !== null;
}

/** Shows the browser's install dialog. The offer can be used once, so it is dropped whatever the answer. */
export async function promptInstall(): Promise<void> {
  const offer = deferred;
  if (offer === null) return;
  setDeferred(null);
  await offer.prompt();
  await offer.userChoice;
}
