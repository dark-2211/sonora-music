/**
 * Procedural 16-bit PCM WAV synthesizer + waveform peak extractor.
 * Generates real playable audio Blob URLs for HTML5 <audio> (HTMLMediaElement)
 * so loadedmetadata, timeupdate, ended, seeking, and volume work natively offline.
 */
(function (global) {
  const Sonora = (global.Sonora = global.Sonora || {});

  const SAMPLE_RATE = 22050;
  const cache = new Map();

  const SCALES = {
    minor: [0, 2, 3, 5, 7, 8, 10, 12],
    dorian: [0, 2, 3, 5, 7, 9, 10, 12],
    maj7: [0, 2, 4, 7, 9, 11, 12, 14],
    lydian: [0, 2, 4, 6, 7, 9, 11, 12],
  };

  function getTrackAudioAsset(track) {
    if (cache.has(track.id)) {
      return cache.get(track.id);
    }

    const asset = synthesizeTrackWav(track);
    cache.set(track.id, asset);
    return asset;
  }

  function getPreviewPeaks(track, barCount = 96) {
    if (cache.has(track.id)) {
      return cache.get(track.id).peaks;
    }
    const peaks = [];
    let seed = hashId(track.id);
    const styleBoost = track.synth.style === 'house' || track.synth.style === 'synthwave' ? 0.22 : 0.08;
    for (let i = 0; i < barCount; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const rnd = (seed & 0xffff) / 0xffff;
      const phrase = 0.55 + 0.35 * Math.sin((i / barCount) * Math.PI * 4);
      const beatPulse = i % 4 === 0 ? 0.18 : 0;
      const val = Math.min(0.96, Math.max(0.14, phrase * (0.45 + rnd * 0.45) + styleBoost + beatPulse));
      peaks.push(val);
    }
    return peaks;
  }

  function synthesizeTrackWav(track) {
    const { style, bpm, rootHz, scale, progression } = track.synth;
    const durationSec = track.durationSec || 28;
    const totalSamples = Math.floor(SAMPLE_RATE * durationSec);
    const floatBuf = new Float32Array(totalSamples);

    const scaleIntervals = SCALES[scale] || SCALES.minor;
    const beatSec = 60 / bpm;
    const stepSec = beatSec / 2;
    const barSec = beatSec * 4;
    const seedBase = hashId(track.id);

    let padPhase1 = 0;
    let padPhase2 = 0;
    let bassPhase = 0;
    let leadPhase = 0;
    let lpState = 0;

    for (let i = 0; i < totalSamples; i++) {
      const t = i / SAMPLE_RATE;
      const barIdx = Math.floor(t / barSec);
      const stepIdx = Math.floor(t / stepSec);
      const stepFrac = (t % stepSec) / stepSec;
      const beatFrac = (t % beatSec) / beatSec;

      const chordSemi = progression[barIdx % progression.length];
      const chordRoot = rootHz * Math.pow(2, chordSemi / 12);
      const thirdFreq = chordRoot * Math.pow(2, (scaleIntervals[2] || 3) / 12);
      const fifthFreq = chordRoot * Math.pow(2, 7 / 12);

      padPhase1 += (2 * Math.PI * chordRoot * 2) / SAMPLE_RATE;
      padPhase2 += (2 * Math.PI * thirdFreq * 2) / SAMPLE_RATE;
      const fifthPhase = 2 * Math.PI * fifthFreq * 2 * t;

      let pad =
        0.22 * Math.sin(padPhase1) +
        0.16 * Math.sin(padPhase2) +
        0.12 * Math.sin(fifthPhase);

      if (style === 'lofi') {
        const barFrac = (t % barSec) / barSec;
        const keyEnv = Math.exp(-barFrac * 2.2);
        pad *= 0.45 + 0.75 * keyEnv;
      } else if (style === 'ambient') {
        const lfo = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.14 * t);
        pad *= lfo * 1.15;
      }

      bassPhase += (2 * Math.PI * chordRoot) / SAMPLE_RATE;
      let bass = 0;
      if (style === 'synthwave' || style === 'house') {
        const bassEnv = Math.exp(-stepFrac * 3.8);
        bass = 0.28 * (0.7 * Math.sin(bassPhase) + 0.3 * Math.tanh(2 * Math.sin(bassPhase))) * (0.35 + 0.65 * bassEnv);
      } else if (style === 'lofi') {
        const bassEnv = Math.exp(-beatFrac * 2.6);
        bass = 0.24 * Math.sin(bassPhase) * bassEnv;
      } else {
        bass = 0.16 * Math.sin(bassPhase);
      }

      const arpPattern = [0, 2, 4, 5, 4, 2, 7, 4];
      const deg = arpPattern[(stepIdx + (seedBase % 5)) % arpPattern.length];
      const leadSemi = chordSemi + (scaleIntervals[deg % scaleIntervals.length] || 0);
      const leadFreq = rootHz * 4 * Math.pow(2, leadSemi / 12);
      leadPhase += (2 * Math.PI * leadFreq) / SAMPLE_RATE;

      const pluckDecay = style === 'neoclassical' ? 4.2 : style === 'ambient' ? 1.8 : 5.5;
      const pluckEnv = Math.exp(-stepFrac * pluckDecay);
      const restMask = (stepIdx + seedBase) % 7 === 0 && style !== 'synthwave' ? 0.2 : 1.0;
      let lead = 0.2 * Math.sin(leadPhase) * pluckEnv * restMask;

      if (style === 'neoclassical') {
        lead += 0.08 * Math.sin(leadPhase * 2) * Math.exp(-stepFrac * 7.5);
      }

      let drums = 0;
      if (style === 'house' || style === 'synthwave' || style === 'lofi') {
        const kick = Math.sin(2 * Math.PI * (48 + 70 * Math.exp(-beatFrac * 26)) * beatFrac) * Math.exp(-beatFrac * 12);
        const isKickBeat = style === 'lofi' ? Math.floor(t / beatSec) % 2 === 0 : true;
        if (isKickBeat) {
          drums += (style === 'house' ? 0.34 : 0.24) * kick;
        }
        const hatEnv = Math.exp(-stepFrac * 28);
        const pseudoNoise = Math.sin(i * 12.9898 + seedBase) * 43758.5453;
        const noise = (pseudoNoise - Math.floor(pseudoNoise)) * 2 - 1;
        drums += (style === 'lofi' ? 0.035 : 0.06) * noise * hatEnv;
      }

      let sample = pad + bass + lead + drums;

      const alpha = style === 'lofi' ? 0.22 : style === 'ambient' ? 0.28 : 0.45;
      lpState = lpState + alpha * (sample - lpState);
      sample = lpState;

      const fadeIn = Math.min(1, t / 0.4);
      const fadeOut = Math.min(1, (durationSec - t) / 1.2);
      sample *= fadeIn * fadeOut;

      floatBuf[i] = Math.tanh(sample * 0.95);
    }

    const peaks = extractPeaks(floatBuf, 96);
    const wavBytes = encodeWav16(floatBuf, SAMPLE_RATE);
    const blob = new Blob([wavBytes], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);

    return { url, peaks, durationSec };
  }

  function extractPeaks(samples, count) {
    const blockSize = Math.floor(samples.length / count);
    const peaks = new Array(count);
    let maxPeak = 0.001;

    for (let i = 0; i < count; i++) {
      const start = i * blockSize;
      const end = Math.min(samples.length, start + blockSize);
      let sumSq = 0;
      for (let j = start; j < end; j++) {
        sumSq += samples[j] * samples[j];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      peaks[i] = rms;
      if (rms > maxPeak) maxPeak = rms;
    }

    return peaks.map((v) => Math.min(0.98, Math.max(0.12, v / maxPeak)));
  }

  function encodeWav16(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, 'data');
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }

    return buffer;
  }

  function writeString(view, offset, str) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  function hashId(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) {
      h = (h * 33) ^ str.charCodeAt(i);
    }
    return Math.abs(h);
  }

  Sonora.getTrackAudioAsset = getTrackAudioAsset;
  Sonora.getPreviewPeaks = getPreviewPeaks;
})(window);
