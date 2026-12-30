/**
 * CLIENT-UI-3: which YouTube frame is playing right now. Only one plays at a time on the page: when a frame reports that
 * it started, the one that was playing is told to pause (each frame subscribes and pauses itself).
 */
let playingId: string | null = null;
const listeners = new Set<() => void>();

export function getPlayingVideo(): string | null {
  return playingId;
}

export function subscribePlayingVideo(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Records `frameId` as the playing frame (`null` when it stopped and it was the playing one). */
export function setPlayingVideo(frameId: string | null, previous?: string): void {
  if (frameId === null) {
    if (previous === undefined || playingId !== previous) return;
  }
  if (playingId === frameId) return;
  playingId = frameId;
  listeners.forEach((listener) => listener());
}
