(function (global) {
  'use strict';

  var ShaeChess = global.ShaeChess = global.ShaeChess || {};
  var STORAGE_KEY = 'shae_chess_muted';

  var ctx = null;
  var noiseBuffer = null;
  var unlocked = false;
  var muted = false;

  function loadMuted() {
    try {
      var val = global.localStorage ? global.localStorage.getItem(STORAGE_KEY) : null;
      muted = (val === '1' || val === 'true');
    } catch (e) {
      muted = false;
    }
  }

  function saveMuted() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      }
    } catch (e) {
      // Ignore storage errors in private browsing
    }
  }

  function getContext() {
    if (ctx) return ctx;
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function getNoiseBuffer(c) {
    if (noiseBuffer) return noiseBuffer;
    var len = Math.floor(c.sampleRate * 0.12);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    var i;
    for (i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.025));
    }
    noiseBuffer = buf;
    return buf;
  }

  function unlock() {
    var c = getContext();
    if (!c) return;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try {
        c.resume();
      } catch (e) {}
    }
    if (!unlocked) {
      try {
        var silent = c.createBuffer(1, 1, 22050);
        var src = c.createBufferSource();
        src.buffer = silent;
        src.connect(c.destination);
        if (typeof src.start === 'function') {
          src.start(0);
        } else if (typeof src.noteOn === 'function') {
          src.noteOn(0);
        }
        unlocked = true;
      } catch (e) {}
    }
  }

  function playWoodTap(delay, pitchStart, pitchEnd, vol, sharpness) {
    var c = getContext();
    if (!c || muted) return;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume(); } catch (e) {}
    }

    var t0 = c.currentTime + (delay || 0);

    // Warm resonant body (Staunton weighted piece hitting wood)
    var osc = c.createOscillator();
    var bodyGain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchStart, t0);
    osc.frequency.exponentialRampToValueAtTime(pitchEnd, t0 + 0.055);

    bodyGain.gain.setValueAtTime(0.001, t0);
    bodyGain.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);

    osc.connect(bodyGain);
    bodyGain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.08);

    // Crisp transient wood click
    var noise = c.createBufferSource();
    noise.buffer = getNoiseBuffer(c);

    var filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(sharpness || 1100, t0);
    filter.Q.setValueAtTime(1.8, t0);

    var clickGain = c.createGain();
    clickGain.gain.setValueAtTime(vol * 0.65, t0);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.032);

    noise.connect(filter);
    filter.connect(clickGain);
    clickGain.connect(c.destination);
    noise.start(t0);
    noise.stop(t0 + 0.04);
  }

  function playTone(delay, freq, type, duration, vol) {
    var c = getContext();
    if (!c || muted) return;
    var t0 = c.currentTime + (delay || 0);

    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  function playMove() {
    unlock();
    playWoodTap(0, 195, 78, 0.34, 980);
  }

  function playCapture() {
    unlock();
    playWoodTap(0, 260, 92, 0.38, 1650);
    playWoodTap(0.038, 175, 68, 0.28, 1250);
  }

  function playCastle() {
    unlock();
    playWoodTap(0, 190, 76, 0.33, 950);
    playWoodTap(0.095, 215, 84, 0.30, 1100);
  }

  function playCheck() {
    unlock();
    playWoodTap(0, 210, 82, 0.32, 1200);
    playTone(0.015, 660, 'sine', 0.22, 0.11);
    playTone(0.015, 990, 'triangle', 0.16, 0.055);
  }

  function playIllegal() {
    unlock();
    var c = getContext();
    if (!c || muted) return;
    var t0 = c.currentTime;
    var osc = c.createOscillator();
    var gain = c.createGain();
    var filter = c.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, t0);
    osc.frequency.exponentialRampToValueAtTime(58, t0 + 0.09);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, t0);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.24, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.10);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.11);
  }

  function playGameOver(won) {
    unlock();
    if (muted) return;
    if (won === true) {
      playTone(0.02, 523.25, 'triangle', 0.28, 0.11);
      playTone(0.10, 659.25, 'triangle', 0.28, 0.11);
      playTone(0.18, 783.99, 'triangle', 0.34, 0.12);
      playTone(0.27, 1046.50, 'sine', 0.55, 0.13);
    } else if (won === false) {
      playTone(0.02, 293.66, 'triangle', 0.26, 0.11);
      playTone(0.13, 246.94, 'triangle', 0.28, 0.10);
      playTone(0.25, 196.00, 'sine', 0.48, 0.12);
    } else {
      playTone(0.02, 392.00, 'sine', 0.34, 0.10);
      playTone(0.12, 587.33, 'sine', 0.38, 0.09);
    }
  }

  function setMuted(val) {
    muted = !!val;
    saveMuted();
  }

  function isMuted() {
    return muted;
  }

  function initUnlockListeners() {
    function onFirstGesture() {
      unlock();
      if (unlocked) {
        global.removeEventListener('touchstart', onFirstGesture, true);
        global.removeEventListener('touchend', onFirstGesture, true);
        global.removeEventListener('mousedown', onFirstGesture, true);
      }
    }
    global.addEventListener('touchstart', onFirstGesture, true);
    global.addEventListener('touchend', onFirstGesture, true);
    global.addEventListener('mousedown', onFirstGesture, true);
  }

  loadMuted();
  initUnlockListeners();

  ShaeChess.Audio = {
    unlock: unlock,
    playMove: playMove,
    playCapture: playCapture,
    playCastle: playCastle,
    playCheck: playCheck,
    playIllegal: playIllegal,
    playGameOver: playGameOver,
    setMuted: setMuted,
    isMuted: isMuted
  };
})(window);
