/**
 * Simulated Waveform Visualizers:
 * 1) SeekWaveformRenderer: interactive track-level amplitude waveform behind the seek slider.
 * 2) LiveSpectrumRenderer: real-time animated harmonic bar visualizer in the Now Playing drawer.
 */
(function (global) {
  const Sonora = (global.Sonora = global.Sonora || {});

  class WaveformVisuals {
    constructor({ seekCanvas, spectrumCanvas }) {
      this.seekCanvas = seekCanvas;
      this.spectrumCanvas = spectrumCanvas;
      this.seekCtx = seekCanvas ? seekCanvas.getContext('2d') : null;
      this.specCtx = spectrumCanvas ? spectrumCanvas.getContext('2d') : null;

      this.peaks = new Array(96).fill(0.28);
      this.progress = 0;
      this.isPlaying = false;
      this.volume = 0.8;
      this.phase = 0;
      this.rafId = null;

      this._handleResize = this._resizeCanvases.bind(this);
      window.addEventListener('resize', this._handleResize);
      this._resizeCanvases();
      this._startLoop();
    }

    _resizeCanvases() {
      if (this.seekCanvas) {
        const rect = this.seekCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          this.seekCanvas.width = Math.floor(rect.width * dpr);
          this.seekCanvas.height = Math.floor(rect.height * dpr);
        }
      }
      if (this.spectrumCanvas) {
        const rect = this.spectrumCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          this.spectrumCanvas.width = Math.floor(rect.width * dpr);
          this.spectrumCanvas.height = Math.floor(rect.height * dpr);
        }
      }
    }

    setPeaks(peaks) {
      if (Array.isArray(peaks) && peaks.length > 0) {
        this.peaks = peaks;
      }
    }

    setState({ progress, isPlaying, volume }) {
      if (typeof progress === 'number' && Number.isFinite(progress)) {
        this.progress = Math.max(0, Math.min(1, progress));
      }
      if (typeof isPlaying === 'boolean') {
        this.isPlaying = isPlaying;
      }
      if (typeof volume === 'number') {
        this.volume = volume;
      }
    }

    _startLoop() {
      const tick = () => {
        if (this.isPlaying) {
          this.phase += 0.085;
        } else {
          this.phase += 0.015;
        }
        this._drawSeekWaveform();
        this._drawLiveSpectrum();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _drawSeekWaveform() {
      const ctx = this.seekCtx;
      const canvas = this.seekCanvas;
      if (!ctx || !canvas) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const count = this.peaks.length;
      const step = w / count;
      const barW = Math.max(2, step * 0.62);
      const activeIdx = Math.floor(this.progress * count);

      for (let i = 0; i < count; i++) {
        const base = this.peaks[i] ?? 0.3;
        const shimmer = this.isPlaying && i === activeIdx
          ? 0.14 * Math.sin(this.phase * 2.4)
          : this.isPlaying && i < activeIdx
            ? 0.04 * Math.sin(this.phase + i * 0.4)
            : 0;

        const norm = Math.max(0.14, Math.min(0.98, base + shimmer));
        const barH = Math.max(3, norm * (h * 0.86));
        const x = i * step + (step - barW) / 2;
        const y = (h - barH) / 2;

        if (i < activeIdx) {
          ctx.fillStyle = '#ff6b4a';
        } else if (i === activeIdx) {
          ctx.fillStyle = '#ffffff';
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        }

        drawRoundedRect(ctx, x, y, barW, barH, barW / 2);
      }
    }

    _drawLiveSpectrum() {
      const ctx = this.specCtx;
      const canvas = this.spectrumCanvas;
      if (!ctx || !canvas) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 42;
      const step = w / barCount;
      const barW = Math.max(3, step * 0.58);
      const peakIndexBase = Math.floor(this.progress * Math.max(1, this.peaks.length - 1));
      const energy = this.peaks[peakIndexBase] ?? 0.4;
      const volScale = 0.25 + 0.75 * this.volume;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#ff6b4a');
      grad.addColorStop(0.5, '#fbbf24');
      grad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = this.isPlaying ? grad : 'rgba(162, 172, 194, 0.35)';

      for (let i = 0; i < barCount; i++) {
        let amp;
        if (this.isPlaying) {
          const waveA = Math.sin(this.phase * 1.4 + i * 0.42);
          const waveB = Math.cos(this.phase * 2.1 - i * 0.27);
          const envelope = 0.45 + 0.55 * Math.sin((i / barCount) * Math.PI);
          amp = (0.18 + 0.62 * energy * Math.abs(waveA * 0.6 + waveB * 0.4) * envelope) * volScale;
        } else {
          const idleWave = 0.14 + 0.08 * Math.sin(this.phase + i * 0.35);
          amp = idleWave;
        }

        const clamped = Math.max(0.08, Math.min(0.94, amp));
        const barH = clamped * (h * 0.84);
        const x = i * step + (step - barW) / 2;
        const y = (h - barH) / 2;
        drawRoundedRect(ctx, x, y, barW, barH, barW / 2);
      }
    }

    destroy() {
      window.removeEventListener('resize', this._handleResize);
      if (this.rafId) cancelAnimationFrame(this.rafId);
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
    ctx.fill();
  }

  Sonora.WaveformVisuals = WaveformVisuals;
})(window);
