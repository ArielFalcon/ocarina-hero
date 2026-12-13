import type { Arrangement } from '../core/ir';
import { frequencyOf, SWITCH2_TUNING, type PitchId, type PitchSpec, type TuningProfile } from '../core/pitches';
import { buildSchedule, type ScheduledNote } from '../core/schedule';
import {
  HARMONICS,
  VOICE,
  breathChains,
  breathCurve,
  harmonicGains,
  haloNoise,
  hissNoise,
  roomImpulse,
  wander,
  wanderScale,
} from './voice-model';

/** One breath: five partials of one fundamental, plus the air layers riding on it. */
interface Voice {
  readonly ctx: AudioContext;
  /** H1..H5. Index 0 is the fundamental. */
  readonly partials: readonly OscillatorNode[];
  readonly partialGains: readonly GainNode[];
  /** Every release fades here: the breath's shape is a value curve, which no other event may touch. */
  readonly gate: GainNode;
}

/** Shared, always-running modulation sources; each voice taps them while it sounds. */
interface Bus {
  readonly master: GainNode;
  readonly halo: AudioNode;
  readonly hiss: AudioNode;
  readonly pitchWander: AudioNode;
  readonly pressure: AudioNode;
}

const NOISE_SECONDS = 4;
const WANDER_SECONDS = 9;
/** Rate for the slow signals (wander, halo noise: all below ~150 Hz); AudioBufferSource resamples them. */
const SLOW_RATE = 8000;
/** Rate the breath buffers are prepared at before a context exists; most devices run at it. */
const USUAL_RATE = 48000;

/** How long the room keeps echoing the app's sound after it stops, for a microphone in the same room. */
const ROOM_ECHO_SECONDS = 0.3;

/** Sample data of the breath buffers, computed once without an AudioContext. */
interface BreathData {
  readonly rate: number;
  readonly halo: Float32Array;
  readonly hiss: Float32Array;
  readonly pitchWander: Float32Array;
  readonly pressure: Float32Array;
  readonly room: [Float32Array, Float32Array];
}

function breathData(rate: number): BreathData {
  return {
    rate,
    halo: haloNoise(NOISE_SECONDS * SLOW_RATE, SLOW_RATE),
    hiss: hissNoise(NOISE_SECONDS * rate, rate),
    pitchWander: wander(WANDER_SECONDS * SLOW_RATE, SLOW_RATE, 9, 0.3, 41),
    pressure: wander(WANDER_SECONDS * SLOW_RATE, SLOW_RATE, 6, 0.3, 53),
    room: roomImpulse(rate),
  };
}
/** A live voice's rise: the attack curve, held at full once it ends. */
const LIVE_RISE = 0.05;

/**
 * Ocarina voice modelled on the Switch 2 (see voice-model.ts). Live notes share
 * one voice; scheduled notes share one voice per breath, so legato passages
 * change note without restarting. Timing uses the AudioContext clock.
 */
export class OcarinaEngine {
  /** `tuning` is read on every note, so a console switch applies from the next one. */
  constructor(private readonly tuning: () => TuningProfile = () => SWITCH2_TUNING) {
    const idle = (globalThis as { requestIdleCallback?: (callback: () => void) => void }).requestIdleCallback;
    idle?.(() => {
      this.data ??= breathData(USUAL_RATE);
    });
  }

  private data: BreathData | null = null;

  private ctx: AudioContext | null = null;
  private bus: Bus | null = null;
  private live: Voice | null = null;
  private livePitch: PitchId | null = null;
  private scheduled: Voice[] = [];
  private timer: number | null = null;
  private generation = 0;
  private pending = false;
  private playback: ScheduledNote[] = [];
  private playbackEnd = 0;
  /** AudioContext time at which the last released voice has faded out. */
  private releasedUntil = 0;

  /** Creates the audio graph lazily; browsers only allow it after a gesture. */
  private ensure(): { ctx: AudioContext; master: AudioNode } {
    if (!this.bus) {
      const ctx = new AudioContext();
      const rate = ctx.sampleRate;
      const data = this.data?.rate === rate ? this.data : breathData(rate);
      this.data = data;

      const master = ctx.createGain();
      master.gain.value = VOICE.master;
      const dry = ctx.createGain();
      dry.gain.value = VOICE.roomDry;
      const room = ctx.createConvolver();
      room.normalize = false;
      room.buffer = stereoBuffer(ctx, data.room, rate);
      const wet = ctx.createGain();
      wet.gain.value = VOICE.roomWet;
      master.connect(dry);
      dry.connect(ctx.destination);
      master.connect(room);
      room.connect(wet);
      wet.connect(ctx.destination);

      const loop = (samples: Float32Array, sampleRate: number): AudioBufferSourceNode => {
        const source = ctx.createBufferSource();
        source.buffer = monoBuffer(ctx, samples, sampleRate);
        source.loop = true;
        source.start();
        return source;
      };
      this.bus = {
        master,
        halo: loop(data.halo, SLOW_RATE),
        hiss: loop(data.hiss, rate),
        pitchWander: loop(data.pitchWander, SLOW_RATE),
        pressure: loop(data.pressure, SLOW_RATE),
      };
      this.ctx = ctx;
    }
    const { ctx, bus } = this;
    if (!ctx) throw new Error('Audio graph missing');
    return { ctx, master: bus.master };
  }

  /** Live key press. A held voice changes note (a finger change) without restarting its breath. */
  noteOn(pitch: PitchSpec, bend = 0): void {
    if (this.live) {
      this.livePitch = pitch.id;
      this.setBend(bend, VOICE.glide);
      return;
    }
    const { ctx, master } = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume();
    this.livePitch = pitch.id;
    const hz = frequencyOf(pitch.id, bend, this.tuning());
    this.live = this.createVoice(ctx, master, [{ hz, startTime: ctx.currentTime }]);
  }

  /** Bends the sounding note. `glide` in seconds: 0 is an instant step. */
  setBend(semitones: number, glide = 0): void {
    const voice = this.live;
    if (!voice || !this.livePitch) return;
    const hz = frequencyOf(this.livePitch, semitones, this.tuning());
    const now = voice.ctx.currentTime;
    const gains = harmonicGains(hz);
    voice.partials.forEach((partial, index) => {
      const param = partial.frequency;
      const target = hz * (index + 1);
      param.cancelScheduledValues(now);
      if (glide > 0) {
        // Linear, not exponential: an asymptotic curve reads as a synth slide.
        param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(target, now + glide);
      } else {
        param.setValueAtTime(target, now);
      }
      if (index > 0) voice.partialGains[index]?.gain.setTargetAtTime(gains[index - 1] ?? 0, now, 0.01);
    });
  }

  noteOff(): void {
    this.stopLive();
  }

  /** Resolves to the absolute AudioContext end time, or zero if cancelled. */
  async play(arrangement: Arrangement): Promise<number> {
    this.stopAll();
    if (arrangement.notes.length === 0) return 0;
    const generation = this.generation;
    const { ctx, master } = this.ensure();
    this.pending = true;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      if (generation !== this.generation) return 0;
      const schedule = buildSchedule(arrangement.notes, arrangement.tempoBpm, ctx.currentTime + 0.01);
      this.playback = schedule;
      this.playbackEnd = Math.max(...schedule.map(note => note.startTime + note.duration)) + VOICE.release;
      this.pending = false;
      const chains = breathChains([...schedule].sort((a, b) => a.startTime - b.startTime));
      let cursor = 0;
      const pump = (): void => {
        const horizon = ctx.currentTime + 1.5;
        while (cursor < chains.length) {
          const chain = chains[cursor];
          if (!chain?.[0] || chain[0].startTime > horizon) break;
          cursor += 1;
          const last = chain[chain.length - 1]!;
          const gap = (chains[cursor]?.[0]?.startTime ?? Infinity) - (last.startTime + last.duration);
          const release = Math.min(VOICE.release, gap);
          const notes = chain.map(note => ({
            hz: frequencyOf(note.pitch, note.bend, this.tuning()),
            startTime: note.startTime,
            duration: note.duration,
          }));
          this.scheduled.push(this.createVoice(ctx, master, notes, release));
        }
        if (cursor >= chains.length) this.clearTimer();
      };
      this.timer = window.setInterval(pump, 250);
      pump();
      return this.playbackEnd;
    } catch (error) {
      if (generation === this.generation) this.stopAll();
      throw error;
    }
  }

  getPlaybackState(): { playing: boolean; noteIndex: number | null } {
    if (this.pending) return { playing: true, noteIndex: null };
    const now = this.ctx?.currentTime;
    if (now === undefined || now >= this.playbackEnd || !this.playback.length) {
      return { playing: false, noteIndex: null };
    }
    const note = this.playback.find(item => now >= item.startTime && now < item.startTime + item.duration);
    return { playing: true, noteIndex: note?.noteIndex ?? null };
  }

  /** Whether the app itself can be heard: a held key, a playing arrangement, or the tail and room echo of either. */
  isSounding(): boolean {
    const now = this.ctx?.currentTime;
    if (now === undefined) return false;
    return this.live !== null || this.pending || now < Math.max(this.releasedUntil, this.playbackEnd) + ROOM_ECHO_SECONDS;
  }

  stopAll(): void {
    this.generation += 1;
    this.pending = false;
    this.playback = [];
    this.playbackEnd = 0;
    this.clearTimer();
    for (const voice of this.scheduled) this.release(voice);
    this.scheduled = [];
    this.stopLive();
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    this.timer = null;
  }

  private stopLive(): void {
    if (!this.live) return;
    const voice = this.live;
    this.live = null;
    this.release(voice);
  }

  /** Lets the air out now: the gate fades and the pitch sags, as at the end of a scheduled breath. */
  private release(voice: Voice): void {
    const now = voice.ctx.currentTime;
    voice.gate.gain.cancelScheduledValues(now);
    voice.gate.gain.setValueAtTime(voice.gate.gain.value, now);
    voice.gate.gain.setTargetAtTime(0, now, VOICE.release / 4.6);
    for (const partial of voice.partials) partial.detune.setTargetAtTime(VOICE.releaseFallCents, now, VOICE.release / 3);
    for (const partial of voice.partials) partial.stop(now + VOICE.release * 3);
    this.releasedUntil = Math.max(this.releasedUntil, now + VOICE.release * 3);
  }

  /**
   * Builds one breath. `notes` with durations is a scheduled breath (shape and
   * release are fixed); a single note without a duration is a live voice held
   * until `release`.
   */
  private createVoice(
    ctx: AudioContext,
    destination: AudioNode,
    notes: readonly { hz: number; startTime: number; duration?: number }[],
    release: number = VOICE.release,
  ): Voice {
    const bus = this.bus;
    const first = notes[0];
    if (!bus || !first) throw new Error('Audio graph missing');
    const start = first.startTime;
    const last = notes[notes.length - 1]!;
    const end = last.duration === undefined ? undefined : last.startTime + Math.max(last.duration, 0.05);

    const breath = ctx.createGain();
    const gate = ctx.createGain();
    const pressure = ctx.createGain();
    breath.connect(gate);
    gate.connect(pressure);
    pressure.connect(destination);

    /** The fundamental's gain also carries the halo: narrow noise added to it modulates the tone. */
    const partials: OscillatorNode[] = [];
    const partialGains: GainNode[] = [];
    const firstGains = harmonicGains(first.hz);
    for (let k = 1; k <= HARMONICS.length + 1; k += 1) {
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      const gain = ctx.createGain();
      gain.gain.value = k === 1 ? 1 : (firstGains[k - 2] ?? 0);
      oscillator.connect(gain);
      gain.connect(breath);
      partials.push(oscillator);
      partialGains.push(gain);
    }

    const haloDepth = ctx.createGain();
    bus.halo.connect(haloDepth);
    haloDepth.connect(partialGains[0]!.gain);
    const halo2 = ctx.createGain();
    halo2.gain.value = 0;
    const halo2Depth = ctx.createGain();
    bus.halo.connect(halo2Depth);
    halo2Depth.connect(halo2.gain);
    partials[1]!.connect(halo2);
    halo2.connect(breath);
    const hiss = ctx.createGain();
    bus.hiss.connect(hiss);
    hiss.connect(breath);
    const airLevels: Array<[GainNode, number]> = [
      [haloDepth, 10 ** (VOICE.haloDb / 20)],
      [halo2Depth, 10 ** (VOICE.halo2Db / 20)],
      [hiss, 10 ** (VOICE.hissDb / 20)],
    ];
    for (const [node, level] of airLevels) {
      node.gain.setValueAtTime(level * (1 + VOICE.airOnsetBoost), start);
      node.gain.setTargetAtTime(level, start, VOICE.airOnsetTau);
    }

    const pitchWander = ctx.createGain();
    pitchWander.gain.value = VOICE.wanderCents * wanderScale(first.hz);
    bus.pitchWander.connect(pitchWander);
    for (const partial of partials) {
      pitchWander.connect(partial.detune);
      partial.detune.setValueAtTime(VOICE.scoopCents, start);
      partial.detune.setTargetAtTime(0, start, VOICE.scoopTau);
    }
    const pressureDepth = ctx.createGain();
    pressureDepth.gain.value = VOICE.pressureDepth;
    bus.pressure.connect(pressureDepth);
    pressureDepth.connect(pressure.gain);

    notes.forEach((note, index) => {
      const gains = harmonicGains(note.hz);
      partials.forEach((partial, k) => {
        const target = note.hz * (k + 1);
        if (index === 0) {
          partial.frequency.setValueAtTime(target, start);
          return;
        }
        const previous = notes[index - 1]!.hz * (k + 1);
        partial.frequency.setValueAtTime(previous, note.startTime);
        partial.frequency.linearRampToValueAtTime(target, note.startTime + VOICE.glide);
        if (k > 0) partialGains[k]!.gain.setTargetAtTime(gains[k - 1] ?? 0, note.startTime, 0.01);
      });
    });

    breath.gain.value = 0;
    if (end === undefined) {
      const rise = breathCurve([{ startTime: start, duration: LIVE_RISE }], [first.hz]);
      breath.gain.setValueCurveAtTime(rise, start, LIVE_RISE);
    } else {
      const shaped = notes.map(note => ({ startTime: note.startTime, duration: Math.max(note.duration ?? 0, 0.05) }));
      breath.gain.setValueCurveAtTime(breathCurve(shaped, notes.map(note => note.hz)), start, end - start);
      gate.gain.setTargetAtTime(0, end, release / 4.6);
      for (const partial of partials) partial.detune.setTargetAtTime(VOICE.releaseFallCents, end, release / 3);
    }

    for (const partial of partials) partial.start(start);
    if (end !== undefined) for (const partial of partials) partial.stop(end + release * 3);

    const nodes: AudioNode[] = [breath, gate, pressure, ...partialGains, haloDepth, halo2, halo2Depth, hiss, pitchWander, pressureDepth];
    partials[0]!.addEventListener(
      'ended',
      () => {
        bus.halo.disconnect(haloDepth);
        bus.halo.disconnect(halo2Depth);
        bus.hiss.disconnect(hiss);
        bus.pitchWander.disconnect(pitchWander);
        bus.pressure.disconnect(pressureDepth);
        for (const node of nodes) node.disconnect();
      },
      { once: true },
    );

    return { ctx, partials, partialGains, gate };
  }
}

function monoBuffer(ctx: BaseAudioContext, data: Float32Array, sampleRate: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, data.length, sampleRate);
  buffer.getChannelData(0).set(data);
  return buffer;
}

function stereoBuffer(ctx: BaseAudioContext, [left, right]: [Float32Array, Float32Array], sampleRate: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, left.length, sampleRate);
  buffer.getChannelData(0).set(left);
  buffer.getChannelData(1).set(right);
  return buffer;
}
