export class LiveService {
  private inputAudioContext: AudioContext | null = null;
  private outputAudioContext: AudioContext | null = null;
  private inputNode: GainNode | null = null;
  private outputNode: GainNode | null = null;
  private sources: Set<AudioBufferSourceNode> = new Set();
  private nextStartTime: number = 0;
  private ws: WebSocket | null = null;
  private active: boolean = false;
  private mediaStream: MediaStream | null = null;

  async connect(onMessage: (text: string | null) => void, onStatus: (status: string) => void) {
    this.active = true;
    this.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    this.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

    this.inputNode = this.inputAudioContext.createGain();
    this.outputNode = this.outputAudioContext.createGain();
    this.outputNode.connect(this.outputAudioContext.destination);

    onStatus("در حال اتصال...");

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/live`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          this.mediaStream = stream;
          onStatus("متصل شد - صحبت کنید");
          this.startAudioInput(stream);
        } catch (err) {
          console.error("Microphone access error:", err);
          onStatus("دسترسی به میکروفون امکان‌پذیر نیست");
          this.disconnect();
        }
      };

      this.ws.onmessage = async (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.status === 'connected') {
            onStatus("متصل شد - صحبت کنید");
          } else if (message.status === 'disconnected') {
            onStatus("قطع شد");
            this.active = false;
          }

          if (message.audio) {
            await this.playAudio(message.audio);
          }

          if (message.interrupted) {
            this.stopAllAudio();
          }

          if (message.text) {
            onMessage(message.text);
          }

          if (message.error) {
            console.error("Live error from server:", message.error);
            onStatus("خطا در اتصال");
            this.active = false;
          }
        } catch (err) {
          console.error("Error parsing message from server:", err);
        }
      };

      this.ws.onclose = () => {
        if (this.active) {
          onStatus("قطع شد");
          this.active = false;
        }
      };

      this.ws.onerror = (err) => {
        console.error("WebSocket connection error:", err);
        onStatus("خطا در ارتباط با سرور");
        this.active = false;
      };
    } catch (err) {
      console.error("Failed to connect WebSocket:", err);
      onStatus("خطا در اتصال");
      this.active = false;
    }
  }

  private startAudioInput(stream: MediaStream) {
    if (!this.inputAudioContext || !this.ws) return;

    const source = this.inputAudioContext.createMediaStreamSource(stream);
    const scriptProcessor = this.inputAudioContext.createScriptProcessor(4096, 1, 1);

    scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
      if (!this.active || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

      const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
      const base64Audio = this.pcmToBase64(inputData);

      this.ws.send(JSON.stringify({ audio: base64Audio }));
    };

    source.connect(scriptProcessor);
    scriptProcessor.connect(this.inputAudioContext.destination);
  }

  private async playAudio(base64: string) {
    if (!this.outputAudioContext || !this.outputNode) return;

    const audioBuffer = await this.decodeAudioData(
      this.decode(base64),
      this.outputAudioContext,
      24000,
      1
    );

    this.nextStartTime = Math.max(this.nextStartTime, this.outputAudioContext.currentTime);

    const source = this.outputAudioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputNode);

    source.addEventListener('ended', () => {
      this.sources.delete(source);
    });

    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;
    this.sources.add(source);
  }

  private stopAllAudio() {
    for (const source of this.sources.values()) {
      source.stop();
      this.sources.delete(source);
    }
    this.nextStartTime = 0;
  }

  async disconnect() {
    this.active = false;
    this.stopAllAudio();
    if (this.ws) {
      try {
        this.ws.close();
      } catch (e) {
        // ignore
      }
      this.ws = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    if (this.inputAudioContext) {
      await this.inputAudioContext.close().catch(() => {});
      this.inputAudioContext = null;
    }
    if (this.outputAudioContext) {
      await this.outputAudioContext.close().catch(() => {});
      this.outputAudioContext = null;
    }
  }

  // --- Helpers ---

  private pcmToBase64(data: Float32Array): string {
    const l = data.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
      const s = Math.max(-1, Math.min(1, data[i]));
      int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const bytes = new Uint8Array(int16.buffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  private decode(base64: string) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }

  private async decodeAudioData(
    data: Uint8Array,
    ctx: AudioContext,
    sampleRate: number,
    numChannels: number,
  ): Promise<AudioBuffer> {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

    for (let channel = 0; channel < numChannels; channel++) {
      const channelData = buffer.getChannelData(channel);
      for (let i = 0; i < frameCount; i++) {
        channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
      }
    }
    return buffer;
  }
}