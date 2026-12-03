/**
 * HTML5 Audio API Controller wrapping HTMLAudioElement (HTMLMediaElement).
 * Explicitly integrates loadedmetadata, timeupdate, ended, play, pause,
 * volumechange, seeking, and seeked event listeners.
 */
(function (global) {
  const Sonora = (global.Sonora = global.Sonora || {});

  class AudioEngine extends EventTarget {
    constructor() {
      super();
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      this.audio.volume = 0.8;

      this.queue = [];
      this.currentIndex = -1;
      this.shuffle = false;
      this.repeat = 'off'; // 'off' | 'all' | 'one'
      this.isSeeking = false;
      this.lastVolume = 0.8;
      this.currentPeaks = [];

      this._bindMediaEvents();
    }

    _bindMediaEvents() {
      const audio = this.audio;

      // 1. loadedmetadata: track duration and metadata become available
      audio.addEventListener('loadedmetadata', () => {
        this._emit('loadedmetadata', {
          duration: audio.duration,
          readyState: audio.readyState,
          track: this.currentTrack,
        });
      });

      // 2. timeupdate: playback position updates continuously
      audio.addEventListener('timeupdate', () => {
        this._emit('timeupdate', {
          currentTime: audio.currentTime,
          duration: Number.isFinite(audio.duration) ? audio.duration : 0,
          isSeeking: this.isSeeking,
        });
      });

      // 3. ended: track finished playing -> advance or repeat
      audio.addEventListener('ended', () => {
        this._emit('ended', {
          track: this.currentTrack,
          repeat: this.repeat,
        });

        if (this.repeat === 'one') {
          audio.currentTime = 0;
          this.play();
          return;
        }
        this.next({ fromEnded: true });
      });

      audio.addEventListener('play', () => {
        this._emit('play', { track: this.currentTrack });
      });

      audio.addEventListener('pause', () => {
        this._emit('pause', { track: this.currentTrack });
      });

      audio.addEventListener('volumechange', () => {
        this._emit('volumechange', {
          volume: audio.volume,
          muted: audio.muted,
        });
      });

      audio.addEventListener('seeking', () => {
        this._emit('seeking', { currentTime: audio.currentTime });
      });

      audio.addEventListener('seeked', () => {
        this._emit('seeked', { currentTime: audio.currentTime });
      });

      audio.addEventListener('error', () => {
        this._emit('mediaerror', {
          code: audio.error ? audio.error.code : 0,
        });
      });
    }

    _emit(name, detail = {}) {
      this.dispatchEvent(new CustomEvent(name, { detail }));
    }

    get currentTrack() {
      if (this.currentIndex < 0 || this.currentIndex >= this.queue.length) {
        return null;
      }
      return this.queue[this.currentIndex];
    }

    get isPlaying() {
      return !this.audio.paused && !this.audio.ended;
    }

    setQueue(tracks, startIndex = 0, autoplay = true) {
      if (!tracks || tracks.length === 0) return;
      this.queue = [...tracks];
      this.loadIndex(Math.max(0, Math.min(startIndex, this.queue.length - 1)), autoplay);
      this._emit('queuechange', { queue: this.queue, currentIndex: this.currentIndex });
    }

    addToQueue(track) {
      if (!track) return;
      if (this.queue.length === 0) {
        this.setQueue([track], 0, true);
        return;
      }
      this.queue.push(track);
      this._emit('queuechange', { queue: this.queue, currentIndex: this.currentIndex });
    }

    loadIndex(index, autoplay = true) {
      if (index < 0 || index >= this.queue.length) return;
      this.currentIndex = index;
      const track = this.queue[index];

      const asset = Sonora.getTrackAudioAsset(track);
      this.currentPeaks = asset.peaks;

      this.audio.src = asset.url;
      this.audio.load();

      this._emit('trackchange', {
        track,
        index: this.currentIndex,
        peaks: this.currentPeaks,
      });

      if (autoplay) {
        this.play();
      }
    }

    async play() {
      if (!this.currentTrack) return;
      try {
        await this.audio.play();
      } catch (err) {
        this._emit('playblocked', { message: err.message });
      }
    }

    pause() {
      this.audio.pause();
    }

    togglePlayPause() {
      if (!this.currentTrack) return;
      if (this.audio.paused) {
        this.play();
      } else {
        this.pause();
      }
    }

    next({ fromEnded = false } = {}) {
      if (this.queue.length === 0) return;

      if (this.shuffle && this.queue.length > 1) {
        let nextIdx = this.currentIndex;
        while (nextIdx === this.currentIndex) {
          nextIdx = Math.floor(Math.random() * this.queue.length);
        }
        this.loadIndex(nextIdx, true);
        return;
      }

      const nextIdx = this.currentIndex + 1;
      if (nextIdx < this.queue.length) {
        this.loadIndex(nextIdx, true);
      } else if (this.repeat === 'all') {
        this.loadIndex(0, true);
      } else if (!fromEnded) {
        this.loadIndex(0, true);
      } else {
        this.audio.pause();
        this._emit('queuecomplete', {});
      }
    }

    prev() {
      if (this.queue.length === 0) return;
      if (this.audio.currentTime > 3) {
        this.seek(0);
        return;
      }
      const prevIdx = (this.currentIndex - 1 + this.queue.length) % this.queue.length;
      this.loadIndex(prevIdx, true);
    }

    seek(seconds) {
      if (!Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
      const clamped = Math.max(0, Math.min(this.audio.duration, seconds));
      this.audio.currentTime = clamped;
    }

    setVolume(val) {
      const clamped = Math.max(0, Math.min(1, Number(val)));
      this.audio.volume = clamped;
      if (clamped > 0) {
        this.lastVolume = clamped;
        if (this.audio.muted) this.audio.muted = false;
      }
    }

    toggleMute() {
      if (this.audio.muted || this.audio.volume === 0) {
        this.audio.muted = false;
        if (this.audio.volume === 0) {
          this.audio.volume = this.lastVolume || 0.7;
        }
      } else {
        this.lastVolume = this.audio.volume;
        this.audio.muted = true;
      }
    }

    toggleShuffle() {
      this.shuffle = !this.shuffle;
      this._emit('modechange', { shuffle: this.shuffle, repeat: this.repeat });
      return this.shuffle;
    }

    cycleRepeat() {
      const order = ['off', 'all', 'one'];
      const idx = order.indexOf(this.repeat);
      this.repeat = order[(idx + 1) % order.length];
      this._emit('modechange', { shuffle: this.shuffle, repeat: this.repeat });
      return this.repeat;
    }
  }

  Sonora.AudioEngine = AudioEngine;
})(window);
