/**
 * "Listen to my game": Practice follows the player's own console through the microphone.
 *
 * The microphone runs only while a song is open in Practice and the page is visible; leaving either releases it, so
 * the browser's recording indicator goes off. Audio is analysed on the device and never stored or sent.
 */
import { NoteListener } from '../../core/note-listener';
import { must } from './dom';
import { practiceHeard } from './practice';
import { APP_BASE, practiceStatus, state } from './state';

const toggle = must<HTMLInputElement>('#listen-game');
const toggleLabel = must<HTMLLabelElement>('#listen-game-toggle');

const UNPROCESSED_AUDIO: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

interface Microphone { readonly stream: MediaStream; context?: AudioContext }

let microphone: Microphone | null = null;
/** Identifies the latest start; a start that resolves after a newer start or a stop is released. */
let startId = 0;

function release(opened: Microphone): void {
  for (const track of opened.stream.getTracks()) track.stop();
  void opened.context?.close();
}

/** Opens the microphone and feeds it to the listener; whatever was opened is released if a later step fails. */
async function open(): Promise<Microphone> {
  const opened: Microphone = { stream: await navigator.mediaDevices.getUserMedia({ audio: UNPROCESSED_AUDIO }) };
  try {
    const context = new AudioContext();
    opened.context = context;
    await context.resume();
    await context.audioWorklet.addModule(`${APP_BASE}worklets/mic-capture.js`);
    const capture = new AudioWorkletNode(context, 'mic-capture', { numberOfInputs: 1, numberOfOutputs: 0 });
    const listener = new NoteListener(context.sampleRate);
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => {
      for (const note of listener.push(event.data)) practiceHeard(note.hz);
    };
    context.createMediaStreamSource(opened.stream).connect(capture);
    return opened;
  } catch (error) {
    release(opened);
    throw error;
  }
}

function stop(): void {
  startId += 1;
  if (microphone) release(microphone);
  microphone = null;
}

function switchOff(message?: string): void {
  stop();
  toggle.checked = false;
  if (message) practiceStatus.textContent = message;
}

async function start(): Promise<void> {
  const id = ++startId;
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') {
    switchOff('This browser cannot listen through a microphone.');
    return;
  }
  try {
    const opened = await open();
    if (id !== startId) {
      release(opened);
      return;
    }
    microphone = opened;
    practiceStatus.textContent = 'Listening. Play the highlighted note in your game.';
  } catch (error) {
    if (id !== startId) return;
    switchOff(error instanceof DOMException && error.name === 'NotAllowedError'
      ? 'Microphone blocked. Allow it for this site to practice with your game.'
      : 'The microphone could not start.');
  }
}

/** Show the switch only where it can work, and release the microphone wherever it cannot. */
export function syncListening(): void {
  const available = state.view === 'lesson' && state.practiceMode && state.songArrangement !== null;
  toggleLabel.hidden = !available;
  if (!available && toggle.checked) switchOff();
}

export function bindListening(): void {
  toggle.addEventListener('change', () => {
    if (toggle.checked) void start();
    else stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && toggle.checked) switchOff();
  });
  syncListening();
}
