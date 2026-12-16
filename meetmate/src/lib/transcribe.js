// Streams a MediaStream to Deepgram as 16-bit PCM and reports transcript lines.

export class Transcriber {
  constructor({ key, language = 'multi', label, diarize = true, workletUrl, onLine, onInterim, onStatus, playback = false }) {
    Object.assign(this, { key, language, label, diarize, workletUrl, onLine, onInterim, onStatus, playback });
    this.closed = false;
  }

  async start(stream) {
    this.stream = stream;
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule(this.workletUrl);
    const src = this.ctx.createMediaStreamSource(stream);
    if (this.playback) src.connect(this.ctx.destination); // keep hearing the meeting tab
    this.node = new AudioWorkletNode(this.ctx, 'pcm16');
    src.connect(this.node);

    const q = new URLSearchParams({
      model: 'nova-3', language: this.language, encoding: 'linear16',
      sample_rate: String(this.ctx.sampleRate), channels: '1', smart_format: 'true',
      punctuate: 'true', interim_results: 'true', endpointing: '400', utterance_end_ms: '1200',
      diarize: String(this.diarize),
    });
    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${q}`, ['token', this.key]);
      this.ws.binaryType = 'arraybuffer';
      this.ws.onopen = () => resolve();
      this.ws.onerror = () => reject(new Error('Could not connect to Deepgram. Check the Deepgram key.'));
      this.ws.onclose = (e) => { if (!this.closed) this.onStatus?.(`Transcription stopped (${e.code}).`); };
      this.ws.onmessage = (m) => this.#onMessage(m.data);
    });
    this.node.port.onmessage = (e) => { if (this.ws.readyState === 1) this.ws.send(e.data); };
    this.keepAlive = setInterval(() => {
      if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ type: 'KeepAlive' }));
    }, 8000);
  }

  #onMessage(data) {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.type !== 'Results') return;
    const alt = msg.channel?.alternatives?.[0];
    const text = alt?.transcript?.trim();
    if (!text) return;
    if (!msg.is_final) { this.onInterim?.(this.label, text); return; }
    let speaker = this.label;
    if (!speaker) {
      const s = alt.words?.find((w) => w.speaker != null)?.speaker;
      speaker = s != null ? `Speaker ${s + 1}` : 'Speaker';
    }
    this.onLine?.({ speaker, text, t: Date.now() });
  }

  stop() {
    this.closed = true;
    clearInterval(this.keepAlive);
    try { this.ws?.readyState === 1 && this.ws.send(JSON.stringify({ type: 'CloseStream' })); } catch {}
    try { this.ws?.close(); } catch {}
    try { this.ctx?.close(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
  }
}
