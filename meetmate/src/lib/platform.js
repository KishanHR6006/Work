// Where we run and how we get audio.
export const isExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;

export async function getMicStream() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    if (isExtension && e.name === 'NotAllowedError') {
      // Side panels cannot show the mic prompt; ask once from a normal tab.
      chrome.tabs.create({ url: chrome.runtime.getURL('app/grant-mic.html') });
      throw new Error('Allow the microphone in the tab that just opened, then press Start again.');
    }
    throw new Error(`Microphone not available: ${e.message}`);
  }
}

export async function getMeetingTabStream() {
  if (isExtension) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab) throw new Error('Open the meeting tab first.');
    if (!/^https?:/.test(tab.url || '')) throw new Error('Switch to the meeting tab (Meet, Teams or Zoom web), then press Start.');
    try {
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
        video: false,
      });
      return { stream, label: tab.title || 'Meeting tab', needsPlayback: true };
    } catch (e) {
      console.warn('tabCapture failed, falling back to picker', e);
    }
  }
  // Web app on a computer, or fallback: let the user pick the tab and tick "Share tab audio".
  if (!navigator.mediaDevices.getDisplayMedia) throw new Error('This device cannot capture a meeting tab. Use Mic mode.');
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  s.getVideoTracks().forEach((t) => t.stop());
  if (!s.getAudioTracks().length) throw new Error('No audio shared. Pick the meeting tab and tick "Share tab audio".');
  return { stream: new MediaStream(s.getAudioTracks()), label: 'Shared tab', needsPlayback: false };
}

let wakeLock;
export async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else { await wakeLock?.release(); wakeLock = null; }
  } catch { /* not critical */ }
}
