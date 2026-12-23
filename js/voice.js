'use strict';
// voice.js — Voice chat while painting with a friend. Your microphone is off until you turn it on.
//
// Each person sends their own voice as a one-way call when their microphone is on, and the other side only listens.
// So turning yours on never turns your friend's on.

const VOICE = { on: false, muted: false, asking: false, stream: null, out: null, in: null, hearing: false };
const voiceAudio = document.createElement('audio');
voiceAudio.autoplay = true;

async function voiceStart() {
  if (VOICE.on || VOICE.asking) return;
  // Quest can't show the "allow microphone?" question inside VR, so it has to be answered on the page first.
  if (renderer.xr.isPresenting) {
    let state = '';
    try {
      state = (await navigator.permissions.query({ name: 'microphone' })).state;
    } catch (e) {}
    if (state !== 'granted') {
      toast('Exit VR and turn voice on once here, so the browser can ask about the microphone');
      SFX.error();
      return;
    }
  }
  VOICE.asking = true;
  try {
    VOICE.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    VOICE.on = true;
    VOICE.muted = false;
    voiceCall();
    toast(MP.conn ? 'Microphone on — your friend can hear you' : 'Microphone ready for when a friend joins');
  } catch (e) {
    toast('The microphone is blocked or missing — check the browser permissions');
    SFX.error();
  }
  VOICE.asking = false;
  P.dirty = true;
}
function voiceStop() {
  VOICE.on = false;
  VOICE.out?.close();
  VOICE.out = null;
  VOICE.stream?.getTracks().forEach((t) => t.stop());
  VOICE.stream = null;
  P.dirty = true;
}
function voiceMute(m) {
  VOICE.muted = m;
  VOICE.stream?.getTracks().forEach((t) => (t.enabled = !m));
  P.dirty = true;
}
// Send my voice (called when the microphone turns on, and again when a friend connects).
function voiceCall() {
  if (!VOICE.stream || !MP.peer || !MP.conn || !MP.conn.open) return;
  VOICE.out?.close();
  VOICE.out = MP.peer.call(MP.conn.peer, VOICE.stream);
}
// A friend's voice arrives: only from the person in this room, and without sending anything back.
function voiceIncoming(call) {
  if (!MP.conn || call.peer !== MP.conn.peer) {
    call.close();
    return;
  }
  VOICE.in?.close();
  VOICE.in = call;
  call.on('stream', (s) => {
    voiceAudio.srcObject = s;
    voiceAudio.play().catch(() => {});
    VOICE.hearing = true;
    P.dirty = true;
  });
  call.on('close', () => {
    if (VOICE.in === call) voiceDeaf();
  });
  call.answer();
}
function voiceDeaf() {
  VOICE.in = null;
  VOICE.hearing = false;
  voiceAudio.srcObject = null;
  P.dirty = true;
}
// The friend left: stop both calls, and the microphone too.
function voiceEnd() {
  VOICE.in?.close();
  voiceDeaf();
  if (VOICE.on) voiceStop();
}
function voiceStatus() {
  const mine = !VOICE.on ? 'Your mic is off' : VOICE.muted ? 'You are muted' : 'Your mic is ON';
  return VOICE.hearing ? mine + ' · hearing your friend' : mine;
}
