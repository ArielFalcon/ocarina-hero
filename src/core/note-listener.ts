/**
 * Hears an ocarina played live: turns a stream of microphone samples into the notes the player attacks.
 *
 * Each hop measures one frame with the shared monophonic detector. A note is heard when a few consecutive frames
 * hold one pitch; it counts as a new note after a break in the sound (silence, or a dip well below the recent playing
 * level) or when the held pitch settles a clear step away from the last one, as when a held note is bent with the stick
 * or D-pad. Frames that glide between pitches never settle, so a slide is heard as its two ends only, and a slow drift
 * within a hold is followed instead of being heard again.
 */
import { detectPitch } from './pitch-detect';

export interface HeardNote {
  /** Seconds since the listener started, at the centre of the first frame of the settled pitch. */
  readonly timeSeconds: number;
  readonly hz: number;
}

const LISTENING = {
  /** Pitch search range; the instrument spans about 520 to 1340 Hz with every bend. */
  minHz: 450,
  maxHz: 1500,
  frameSeconds: 0.025,
  hopSeconds: 0.008,
  /** Detector confidence a frame needs to carry a pitch. */
  minConfidence: 0.85,
  /** Quietest frame level (RMS, full scale 1) that can carry a pitch. */
  minLevel: 0.002,
  /** Consecutive pitched frames that must agree, within `settleCents`, before a note is heard. */
  settleFrames: 5,
  settleCents: 20,
  /** Step, in cents, between settled pitches that makes a held note a new one. */
  stepCents: 60,
  /** A frame below this share of the recent playing level is a break in the sound, or the room's echo after one. */
  breakRatio: 0.3,
  levelHalfLifeSeconds: 0.5,
  /** Consecutive quiet frames that end a note, so one dip cannot split it. */
  breakFrames: 2,
} as const;

const centsBetween = (hz: number, reference: number): number => 1200 * Math.log2(hz / reference);

export class NoteListener {
  private readonly frameLength: number;
  private readonly hopLength: number;
  private readonly levelDecayPerHop: number;
  /** Samples not yet measured; the first one sits at `bufferStart` samples since the start. */
  private buffer = new Float32Array(0);
  private bufferStart = 0;
  private settling: { timeSeconds: number; hz: number }[] = [];
  /** Pitch of the note being held, followed as it drifts; null after a break. */
  private heldHz: number | null = null;
  private recentLevel = 0;
  private quietRun = 0;

  constructor(private readonly sampleRate: number) {
    this.frameLength = Math.round(LISTENING.frameSeconds * sampleRate);
    this.hopLength = Math.max(1, Math.round(LISTENING.hopSeconds * sampleRate));
    this.levelDecayPerHop = 0.5 ** (this.hopLength / sampleRate / LISTENING.levelHalfLifeSeconds);
  }

  /** Feeds the next samples of the stream and returns the notes heard in them, in order. */
  push(samples: Float32Array): HeardNote[] {
    const joined = new Float32Array(this.buffer.length + samples.length);
    joined.set(this.buffer);
    joined.set(samples, this.buffer.length);
    const heard: HeardNote[] = [];
    let offset = 0;
    for (; offset + this.frameLength <= joined.length; offset += this.hopLength) {
      const centre = (this.bufferStart + offset + this.frameLength / 2) / this.sampleRate;
      const note = this.measure(joined.subarray(offset, offset + this.frameLength), centre);
      if (note) heard.push(note);
    }
    this.buffer = joined.slice(offset);
    this.bufferStart += offset;
    return heard;
  }

  private measure(frame: Float32Array, timeSeconds: number): HeardNote | null {
    let energy = 0;
    for (const value of frame) energy += value * value;
    const level = Math.sqrt(energy / frame.length);
    this.recentLevel = Math.max(level, this.recentLevel * this.levelDecayPerHop);
    if (level < Math.max(LISTENING.minLevel, LISTENING.breakRatio * this.recentLevel)) {
      this.countQuietFrame();
      return null;
    }
    const { hz, confidence } = detectPitch(frame, this.sampleRate, { minHz: LISTENING.minHz, maxHz: LISTENING.maxHz });
    if (confidence < LISTENING.minConfidence || hz <= 0) {
      this.settling = [];
      return null;
    }
    this.quietRun = 0;
    return this.settle(timeSeconds, hz);
  }

  private countQuietFrame(): void {
    this.settling = [];
    this.quietRun += 1;
    if (this.quietRun >= LISTENING.breakFrames) this.heldHz = null;
  }

  private settle(timeSeconds: number, hz: number): HeardNote | null {
    this.settling.push({ timeSeconds, hz });
    if (this.settling.length > LISTENING.settleFrames) this.settling.shift();
    if (this.settling.length < LISTENING.settleFrames) return null;
    const pitches = this.settling.map(item => item.hz).sort((a, b) => a - b);
    if (centsBetween(pitches.at(-1)!, pitches[0]!) > LISTENING.settleCents) return null;
    const settled = pitches[Math.floor(pitches.length / 2)]!;
    const isNew = this.heldHz === null || Math.abs(centsBetween(settled, this.heldHz)) > LISTENING.stepCents;
    this.heldHz = settled;
    return isNew ? { timeSeconds: this.settling[0]!.timeSeconds, hz: settled } : null;
  }
}
