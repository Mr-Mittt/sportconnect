import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canInstallApp, promptInstall, startInstallPromptCapture } from './installPrompt';

function offer() {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: ReturnType<typeof vi.fn>;
    userChoice: Promise<{ outcome: 'accepted' }>;
  };
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  return event;
}

describe('installPrompt', () => {
  let stop: () => void;
  beforeEach(() => {
    stop = startInstallPromptCapture(window);
  });
  afterEach(() => stop());

  it('offers nothing until the browser fires beforeinstallprompt', () => {
    expect(canInstallApp()).toBe(false);
    window.dispatchEvent(offer());
    expect(canInstallApp()).toBe(true);
  });

  it('keeps the offer for our button: the browser default is cancelled', () => {
    const event = offer();
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('shows the browser dialog once and then drops the offer', async () => {
    const event = offer();
    window.dispatchEvent(event);
    await promptInstall();
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(canInstallApp()).toBe(false);
    await promptInstall();
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it('hides the offer once the app is installed', () => {
    window.dispatchEvent(offer());
    window.dispatchEvent(new Event('appinstalled'));
    expect(canInstallApp()).toBe(false);
  });
});
