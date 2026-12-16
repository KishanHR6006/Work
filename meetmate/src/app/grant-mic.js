navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
  s.getTracks().forEach((t) => t.stop());
  document.getElementById('msg').innerHTML = '✓ Microphone allowed. Close this tab and press <b>Start</b> in MeetMate.';
}).catch(() => {
  document.getElementById('msg').textContent = 'Microphone was blocked. Click the lock icon in the address bar, allow Microphone, then reload this page.';
});
