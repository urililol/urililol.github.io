import { hasLineOfSight } from '../game/ShipLayout';
import { Vec3 } from '../game/types';
import { RemotePlayerPose } from './NetTypes';

interface RemoteVoiceNode {
  audioEl: HTMLAudioElement;
  source: MediaStreamAudioSourceNode;
  filter: BiquadFilterNode;
  panner: PannerNode;
  gain: GainNode;
  analyser: AnalyserNode;
  bins: Uint8Array<ArrayBuffer>;
}

/**
 * Spatial 3D proximity voice chat powered by WebRTC + Web Audio API:
 * - HRTF distance attenuation around the ship
 * - Underwater bubbly low-pass modulation (320 Hz +/- 110 Hz) when either speaker is submerged!
 * - Muffled bulkhead/deck occlusion (780 Hz) when separated by a closed watertight door or floor!
 */
export class VoiceEngine {
  private ctx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));
  private remoteNodes = new Map<string, RemoteVoiceNode>();
  public micEnabled = false;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  async enableMic(): Promise<MediaStream | null> {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;

    if (this.localStream) {
      this.muted = false;
      this.localStream.getAudioTracks().forEach((t) => (t.enabled = true));
      this.micEnabled = true;
      return this.localStream;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.localStream = stream;
    const src = ctx.createMediaStreamSource(stream);
    this.localAnalyser = ctx.createAnalyser();
    this.localAnalyser.fftSize = 128;
    this.localBins = new Uint8Array(new ArrayBuffer(this.localAnalyser.frequencyBinCount));
    src.connect(this.localAnalyser);
    this.micEnabled = true;
    this.muted = false;
    return stream;
  }

  toggleMute(): boolean {
    if (!this.localStream) return this.muted;
    this.muted = !this.muted;
    this.localStream.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
    return this.muted;
  }

  getLocalSpeakingLevel(): number {
    if (!this.localAnalyser || !this.micEnabled || this.muted) return 0;
    this.localAnalyser.getByteFrequencyData(this.localBins);
    let sum = 0;
    for (let i = 0; i < this.localBins.length; i++) sum += this.localBins[i];
    const avg = sum / this.localBins.length;
    return Math.min(1, Math.max(0, (avg - 8) / 52));
  }

  getPeerSpeakingLevel(peerId: string): number {
    const node = this.remoteNodes.get(peerId);
    if (!node) return 0;
    node.analyser.getByteFrequencyData(node.bins);
    let sum = 0;
    for (let i = 0; i < node.bins.length; i++) sum += node.bins[i];
    const avg = sum / node.bins.length;
    return Math.min(1, Math.max(0, (avg - 8) / 52));
  }

  attachRemoteStream(peerId: string, stream: MediaStream): void {
    this.removeRemoteStream(peerId);
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Hidden muted <audio> element ensures Chromium WebRTC continues pumping media into Web Audio
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', '');
    audioEl.muted = true;
    audioEl.srcObject = stream;
    audioEl.play().catch(() => {});

    const source = ctx.createMediaStreamSource(stream);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 18000;
    filter.Q.value = 1.2;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.6;
    panner.maxDistance = 26;
    panner.rolloffFactor = 1.4;

    const gain = ctx.createGain();
    gain.gain.value = 1.15;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    source.connect(filter);
    filter.connect(panner);
    panner.connect(gain);
    gain.connect(ctx.destination);
    source.connect(analyser);

    this.remoteNodes.set(peerId, { audioEl, source, filter, panner, gain, analyser, bins });
  }

  removeRemoteStream(peerId: string): void {
    const node = this.remoteNodes.get(peerId);
    if (!node) return;
    try {
      node.source.disconnect();
      node.filter.disconnect();
      node.panner.disconnect();
      node.gain.disconnect();
      node.analyser.disconnect();
      node.audioEl.srcObject = null;
      node.audioEl.remove();
    } catch {
      // ignore cleanup errors
    }
    this.remoteNodes.delete(peerId);
  }

  updateSpatial(
    listenerPos: Vec3,
    listenerFwd: Vec3,
    localSubmerged: boolean,
    hatchOpen: boolean,
    bulkheadOpen: boolean,
    remotePoses: Map<string, RemotePlayerPose>,
    elapsedTime: number,
  ): void {
    if (!this.ctx || this.remoteNodes.size === 0) return;
    const now = this.ctx.currentTime;
    const listener = this.ctx.listener;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(listenerPos.x, now, 0.05);
      listener.positionY.setTargetAtTime(listenerPos.y, now, 0.05);
      listener.positionZ.setTargetAtTime(listenerPos.z, now, 0.05);
      listener.forwardX.setTargetAtTime(listenerFwd.x, now, 0.05);
      listener.forwardY.setTargetAtTime(listenerFwd.y, now, 0.05);
      listener.forwardZ.setTargetAtTime(listenerFwd.z, now, 0.05);
      listener.upX.setTargetAtTime(0, now, 0.05);
      listener.upY.setTargetAtTime(1, now, 0.05);
      listener.upZ.setTargetAtTime(0, now, 0.05);
    }

    for (const [peerId, node] of this.remoteNodes) {
      const pose = remotePoses.get(peerId);
      if (!pose) continue;

      const peerEye: Vec3 = { x: pose.x, y: pose.y + 1.5, z: pose.z };
      if (node.panner.positionX) {
        node.panner.positionX.setTargetAtTime(peerEye.x, now, 0.06);
        node.panner.positionY.setTargetAtTime(peerEye.y, now, 0.06);
        node.panner.positionZ.setTargetAtTime(peerEye.z, now, 0.06);
      }

      let targetCutoff = 18000;
      if (localSubmerged || pose.submerged) {
        // Bubbly underwater voice filter!
        targetCutoff = 320 + Math.sin(elapsedTime * 22) * 110;
      } else if (!hasLineOfSight(listenerPos, peerEye, hatchOpen, bulkheadOpen)) {
        // Muffled behind watertight bulkhead door or between deck & hold!
        targetCutoff = 780;
      }
      node.filter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
    }
  }

  dispose(): void {
    for (const peerId of Array.from(this.remoteNodes.keys())) {
      this.removeRemoteStream(peerId);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micEnabled = false;
  }
}
