// Everything about listening to the visitor: the "Speak" button (one question at a time)
// and "Live" mode (a hands-free back-and-forth conversation). Uses the browser's built-in speech recognition.
import { $, S } from './state.js';
import { setMood, refreshStatus } from './mood.js';
import { stopSpeaking } from './speech.js';

// Chrome and Edge call it "SpeechRecognition" (some versions add a "webkit" prefix). Other browsers don't have it.
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Friendly explanations for the errors the microphone can produce.
const MIC_ERRORS = {
  'not-allowed': 'Microphone blocked. Allow access in the address bar, then try again.',
  'service-not-allowed': 'Voice input is blocked in this view. Open the site in Chrome and try again.',
  'audio-capture': 'No microphone found. Check that one is connected.',
  network: 'Voice recognition needs an internet connection.',
  'no-speech': "I didn't hear anything. Try again a bit closer to the mic.",
};

/** The last thing the browser heard: its text, and whether the person has finished that sentence. */
function lastHeard(event) {
  const result = event.results[event.results.length - 1];
  return { text: (result[0].transcript || '').trim(), isFinal: result.isFinal };
}

/** Creates a recogniser set up for Indian English that reports half-finished sentences as they are spoken. */
function newRecognizer() {
  const recognizer = new SpeechRecognition();
  recognizer.lang = 'en-IN';
  recognizer.interimResults = true;
  recognizer.maxAlternatives = 1;
  return recognizer;
}

/**
 * Sets everything up and returns the controls the rest of the page needs.
 *  - send(text, options): sends a message to Vox
 *  - notice(text): shows a small note in the conversation
 *  - showInterim(text): puts half-heard words into the message box
 */
export function initVoiceInput({ send, notice, showInterim }) {
  // ---------------------------------------------------------------------------------------
  // The "Speak" button: listen once, then send what was said
  // ---------------------------------------------------------------------------------------
  const micButton = $('#mic'),
    wave = $('#wave');
  let recognizer = null,
    listening = false;
  let audioContext = null,
    micStream = null,
    waveFrame = 0;

  /** Draws the little moving bars on the mic button, and records how loud the voice is (S.level). */
  async function startWave() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    wave.width = (wave.clientWidth || 130) * ratio;
    wave.height = (wave.clientHeight || 30) * ratio;
    const canvas = wave.getContext('2d');
    let analyser = null;
    try {
      // On phones we skip this second microphone stream, because it would steal the mic from speech recognition.
      if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) throw new Error('phone');
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!listening) {
        micStream.getTracks().forEach(track => track.stop());
        return;
      } // stopped while asking permission
      audioContext = new AudioContext();
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 64;
      audioContext.createMediaStreamSource(micStream).connect(analyser);
    } catch {
      analyser = null;
    } // no loudness reading: draw gentle fake movement instead

    const BARS = 24,
      barWidth = wave.width / BARS,
      loudness = new Uint8Array(32);
    const colour = getComputedStyle(document.documentElement).getPropertyValue('--danger').trim() || '#E5484D';
    (function drawFrame() {
      canvas.clearRect(0, 0, wave.width, wave.height);
      if (analyser) analyser.getByteFrequencyData(loudness);
      let total = 0;
      for (let i = 0; i < BARS; i++) {
        const value = analyser ? loudness[i] / 255 : 0.25 + 0.15 * Math.sin(Date.now() / 150 + i);
        total += value;
        const height = Math.max(4 * ratio, value * wave.height);
        canvas.fillStyle = colour;
        canvas.beginPath();
        canvas.roundRect(
          i * barWidth + barWidth * 0.2,
          (wave.height - height) / 2,
          barWidth * 0.6,
          height,
          barWidth * 0.3,
        );
        canvas.fill();
      }
      S.level = total / BARS; // the avatars use this to react to your voice
      waveFrame = requestAnimationFrame(drawFrame);
    })();
  }

  function stopWave() {
    cancelAnimationFrame(waveFrame);
    micStream?.getTracks().forEach(track => track.stop());
    audioContext?.close();
    micStream = audioContext = null;
    S.level = 0;
    wave.getContext('2d').clearRect(0, 0, wave.width, wave.height);
  }

  function setListening(on) {
    listening = on;
    micButton.setAttribute('aria-pressed', on);
    $('#miclabel').textContent = on ? 'Stop' : 'Speak';
    if (on) {
      setMood('listening');
      startWave();
    } else {
      stopWave();
      if (S.mood === 'listening') setMood('idle');
    }
  }

  function toggleMic() {
    if (!SpeechRecognition) {
      notice('Voice input works in Chrome and Edge. You can still type.');
      return;
    }
    if (listening) {
      recognizer.stop();
      return;
    }

    stopSpeaking();
    let heard = '',
      sent = false;
    recognizer = newRecognizer();
    recognizer.onstart = () => setListening(true);
    recognizer.onresult = event => {
      const { text, isFinal } = lastHeard(event);
      heard = text;
      if (isFinal && text) {
        sent = true;
        send(text);
      } else showInterim(text); // show the half-heard words while the person is still talking
    };
    recognizer.onerror = event => {
      if (event.error !== 'aborted' && MIC_ERRORS[event.error]) notice(MIC_ERRORS[event.error]);
    };
    // Some phones stop before marking the sentence as finished. In that case we still use what was heard.
    recognizer.onend = () => {
      setListening(false);
      if (!sent && heard.length > 1) send(heard);
    };
    try {
      recognizer.start();
    } catch {
      notice('Could not start the microphone. Try again.');
    }
  }

  // ---------------------------------------------------------------------------------------
  // "Live" mode: a hands-free conversation. Listen, answer out loud, listen again, repeat.
  // ---------------------------------------------------------------------------------------
  let live = false,
    busy = false; // busy = Vox is currently answering, so don't listen yet
  let liveRecognizer = null,
    fakeLevelTimer = 0,
    retries = 0;

  /** Shows what you said (who = 'you') or what Vox is saying (who = 'vox') on the Live screen. */
  function liveCaption(text, who) {
    if (who === 'you') {
      $('#liveyou').textContent = text ? `“${text}”` : '';
      $('#livevox').textContent = '';
    } else $('#livevox').textContent = text;
  }

  function stopLiveRecognizer() {
    try {
      liveRecognizer?.abort();
    } catch {
      /* it was not running */
    }
  }

  function listenLive() {
    if (!live || S.muted || busy) return;
    let heard = '',
      failed = false;
    liveRecognizer = newRecognizer();
    liveRecognizer.onstart = () => {
      if (live) setMood('listening');
    };
    liveRecognizer.onresult = event => {
      heard = lastHeard(event).text;
      retries = 0;
      liveCaption(heard, 'you');
    };
    liveRecognizer.onerror = event => {
      // A blocked or missing microphone cannot be fixed by trying again, so leave Live mode and explain.
      if (['not-allowed', 'service-not-allowed', 'network', 'audio-capture'].includes(event.error)) {
        failed = true;
        endLive();
        notice(MIC_ERRORS[event.error]);
      }
    };
    liveRecognizer.onend = () => {
      if (!live || failed) return;
      if (S.mood === 'listening') setMood('idle');
      if (heard.trim().length > 1) answerLive(heard);
      else setTimeout(listenLive, Math.min(350 + retries++ * 150, 1500)); // heard nothing: wait a little, then listen again
    };
    try {
      liveRecognizer.start();
    } catch {
      setTimeout(listenLive, 600);
    }
  }

  /** Sends what was heard, speaks the answer aloud, then goes back to listening. */
  async function answerLive(text) {
    busy = true;
    liveCaption(text, 'you');
    await send(text, { forceSpeak: true });
    busy = false;
    if (live) setTimeout(listenLive, 350);
  }

  function startLive() {
    if (!SpeechRecognition) {
      notice('Live voice works in Chrome and Edge. You can still type.');
      return;
    }
    stopSpeaking();
    live = true;
    S.muted = false;
    busy = false;
    $('#lvmute').setAttribute('aria-pressed', 'false');
    $('#lvmute span').textContent = 'Mute';
    document.body.classList.add('live');
    $('#live').setAttribute('aria-hidden', 'false');
    liveCaption('', 'you');
    // Live mode has no volume meter, so the avatar gets a small random "listening" wobble instead.
    clearInterval(fakeLevelTimer);
    fakeLevelTimer = setInterval(() => {
      if (S.mood === 'listening') S.level = 0.12 + Math.random() * 0.3;
    }, 120);
    refreshStatus();
    listenLive();
  }

  function endLive() {
    if (!live) return;
    live = false;
    S.muted = false;
    busy = false;
    S.level = 0;
    clearInterval(fakeLevelTimer);
    stopLiveRecognizer();
    stopSpeaking();
    document.body.classList.remove('live');
    $('#live').setAttribute('aria-hidden', 'true');
    setMood('idle');
  }

  function toggleMute() {
    S.muted = !S.muted;
    $('#lvmute').setAttribute('aria-pressed', S.muted);
    $('#lvmute span').textContent = S.muted ? 'Unmute' : 'Mute';
    if (S.muted) {
      stopLiveRecognizer();
      if (S.mood === 'listening') setMood('idle');
      refreshStatus();
    } else {
      refreshStatus();
      if (!busy && !S.talking) listenLive();
    }
  }

  // ---------------------------------------------------------------------------------------
  // Buttons and keys
  // ---------------------------------------------------------------------------------------
  micButton.addEventListener('click', toggleMic);
  $('#livebtn').addEventListener('click', startLive);
  $('#lvend').addEventListener('click', endLive);
  $('#lvmute').addEventListener('click', toggleMute);
  // Tapping Vox on the Live screen interrupts whatever it is saying.
  $('#tap').addEventListener('click', () => {
    if (S.talking || speechSynthesis.speaking) stopSpeaking();
  });
  addEventListener('keydown', event => {
    if (event.key === 'Escape') endLive();
  });

  return {
    isLive: () => live,
    liveCaption,
  };
}
