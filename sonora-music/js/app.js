(function (global) {
  const Sonora = (global.Sonora = global.Sonora || {});
  const {
    ARTISTS,
    ALBUMS,
    PLAYLISTS,
    TRACKS,
    artistById,
    albumById,
    trackById,
    playlistById,
    AudioEngine,
    WaveformVisuals,
    getPreviewPeaks,
  } = Sonora;

  const LIKED_STORAGE_KEY = 'sonora_liked_tracks_v1';

  const state = {
    view: 'discover',
    detailId: null,
    searchQuery: '',
    selectedGenre: 'All',
    likedIds: loadLikedIds(),
    queueOpen: window.innerWidth > 1100,
    telemetryOpen: false,
  };

  const engine = new AudioEngine();
  const dom = {};
  let visuals = null;
  let toastTimer = null;

  function loadLikedIds() {
    try {
      const raw = localStorage.getItem(LIKED_STORAGE_KEY);
      if (raw) return new Set(JSON.parse(raw));
    } catch {
      // Ignore storage errors
    }
    return new Set(['trk-01', 'trk-04', 'trk-10']);
  }

  function saveLikedIds() {
    try {
      localStorage.setItem(LIKED_STORAGE_KEY, JSON.stringify([...state.likedIds]));
    } catch {
      // Ignore storage errors
    }
  }

  function init() {
    cacheDom();
    visuals = new WaveformVisuals({
      seekCanvas: dom.seekWaveformCanvas,
      spectrumCanvas: dom.liveSpectrumCanvas,
    });

    renderSidebarPlaylists();
    updateLikedBadge();
    bindNavigationAndFilters();
    bindPlayerControls();
    bindEngineEvents();
    bindKeyboardShortcuts();

    dom.queueDrawer.classList.toggle('collapsed', !state.queueOpen);
    dom.toggleQueueBtn.classList.toggle('active', state.queueOpen);

    const initialTracks = PLAYLISTS[0].trackIds.map((id) => trackById[id]).filter(Boolean);
    engine.setQueue(initialTracks, 0, false);

    renderCurrentView();
    updateVolumeUI(engine.audio.volume, engine.audio.muted);
  }

  function cacheDom() {
    dom.sidebar = document.getElementById('sidebar');
    dom.sidebarBackdrop = document.getElementById('sidebar-backdrop');
    dom.openSidebarBtn = document.getElementById('open-sidebar-btn');
    dom.closeSidebarBtn = document.getElementById('close-sidebar-btn');
    dom.sidebarPlaylistLinks = document.getElementById('sidebar-playlist-links');
    dom.likedCountBadge = document.getElementById('liked-count-badge');

    dom.searchInput = document.getElementById('search-input');
    dom.clearSearchBtn = document.getElementById('clear-search-btn');
    dom.genreFilters = document.getElementById('genre-filters');
    dom.mainContent = document.getElementById('main-content');

    dom.queueDrawer = document.getElementById('queue-drawer');
    dom.toggleQueueBtn = document.getElementById('toggle-queue-btn');
    dom.closeQueueBtn = document.getElementById('close-queue-btn');
    dom.drawerArt = document.getElementById('drawer-art');
    dom.drawerTitle = document.getElementById('drawer-title');
    dom.drawerArtist = document.getElementById('drawer-artist');
    dom.drawerSpec = document.getElementById('drawer-spec');
    dom.visualizerState = document.getElementById('visualizer-state');
    dom.liveSpectrumCanvas = document.getElementById('live-spectrum-canvas');
    dom.queueCount = document.getElementById('queue-count');
    dom.queueList = document.getElementById('queue-list');

    dom.telemetryPanel = document.getElementById('telemetry-panel');
    dom.toggleInspectorBtn = document.getElementById('toggle-inspector-btn');
    dom.closeInspectorBtn = document.getElementById('close-inspector-btn');
    dom.telTime = document.getElementById('tel-time');
    dom.telDuration = document.getElementById('tel-duration');
    dom.telVolume = document.getElementById('tel-volume');
    dom.telReady = document.getElementById('tel-ready');
    dom.telemetryLog = document.getElementById('telemetry-log');

    dom.playerArtBtn = document.getElementById('player-art-btn');
    dom.playerArt = document.getElementById('player-art');
    dom.playerArtEq = document.getElementById('player-art-eq');
    dom.playerTitleBtn = document.getElementById('player-title-btn');
    dom.playerArtistBtn = document.getElementById('player-artist-btn');
    dom.playerLikeBtn = document.getElementById('player-like-btn');

    dom.btnShuffle = document.getElementById('btn-shuffle');
    dom.btnPrev = document.getElementById('btn-prev');
    dom.btnPlayPause = document.getElementById('btn-play-pause');
    dom.iconPlay = document.getElementById('icon-play');
    dom.iconPause = document.getElementById('icon-pause');
    dom.btnNext = document.getElementById('btn-next');
    dom.btnRepeat = document.getElementById('btn-repeat');
    dom.repeatOneBadge = document.getElementById('repeat-one-badge');

    dom.timeCurrent = document.getElementById('time-current');
    dom.timeDuration = document.getElementById('time-duration');
    dom.seekWaveformCanvas = document.getElementById('seek-waveform-canvas');
    dom.seekSlider = document.getElementById('seek-slider');

    dom.btnMiniVisualizer = document.getElementById('btn-mini-visualizer');
    dom.btnMute = document.getElementById('btn-mute');
    dom.iconVolHigh = document.getElementById('icon-vol-high');
    dom.iconVolMuted = document.getElementById('icon-vol-muted');
    dom.volumeSlider = document.getElementById('volume-slider');
    dom.volumePct = document.getElementById('volume-pct');

    dom.toast = document.getElementById('toast');
  }

  function bindNavigationAndFilters() {
    document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.dataset.view);
        closeMobileSidebar();
      });
    });

    dom.openSidebarBtn.addEventListener('click', () => {
      dom.sidebar.classList.add('open');
      dom.sidebarBackdrop.classList.add('open');
    });

    dom.closeSidebarBtn.addEventListener('click', closeMobileSidebar);
    dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    dom.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim();
      dom.clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
      renderCurrentView();
    });

    dom.clearSearchBtn.addEventListener('click', () => {
      state.searchQuery = '';
      dom.searchInput.value = '';
      dom.clearSearchBtn.classList.add('hidden');
      renderCurrentView();
    });

    dom.genreFilters.addEventListener('click', (e) => {
      const pill = e.target.closest('.genre-pill');
      if (!pill) return;
      state.selectedGenre = pill.dataset.genre;
      dom.genreFilters.querySelectorAll('.genre-pill').forEach((p) => {
        p.classList.toggle('active', p === pill);
      });
      renderCurrentView();
    });

    const toggleQueue = () => {
      state.queueOpen = !state.queueOpen;
      dom.queueDrawer.classList.toggle('collapsed', !state.queueOpen);
      dom.toggleQueueBtn.classList.toggle('active', state.queueOpen);
      dom.btnMiniVisualizer.classList.toggle('active', state.queueOpen);
      if (state.queueOpen && visuals) {
        requestAnimationFrame(() => visuals._resizeCanvases());
      }
    };

    dom.toggleQueueBtn.addEventListener('click', toggleQueue);
    dom.btnMiniVisualizer.addEventListener('click', toggleQueue);
    dom.closeQueueBtn.addEventListener('click', toggleQueue);

    dom.toggleInspectorBtn.addEventListener('click', () => {
      state.telemetryOpen = !state.telemetryOpen;
      dom.telemetryPanel.classList.toggle('hidden', !state.telemetryOpen);
      dom.toggleInspectorBtn.classList.toggle('active', state.telemetryOpen);
    });

    dom.closeInspectorBtn.addEventListener('click', () => {
      state.telemetryOpen = false;
      dom.telemetryPanel.classList.add('hidden');
      dom.toggleInspectorBtn.classList.remove('active');
    });
  }

  function closeMobileSidebar() {
    dom.sidebar.classList.remove('open');
    dom.sidebarBackdrop.classList.remove('open');
  }

  function bindPlayerControls() {
    dom.btnPlayPause.addEventListener('click', () => engine.togglePlayPause());
    dom.btnPrev.addEventListener('click', () => engine.prev());
    dom.btnNext.addEventListener('click', () => engine.next());

    dom.btnShuffle.addEventListener('click', () => {
      const active = engine.toggleShuffle();
      dom.btnShuffle.classList.toggle('active', active);
      showToast(active ? 'Shuffle enabled' : 'Shuffle disabled');
    });

    dom.btnRepeat.addEventListener('click', () => {
      const mode = engine.cycleRepeat();
      dom.btnRepeat.classList.toggle('active', mode !== 'off');
      dom.repeatOneBadge.classList.toggle('hidden', mode !== 'one');
      dom.btnRepeat.title = `Repeat: ${mode.toUpperCase()}`;
      showToast(`Repeat mode: ${mode === 'off' ? 'Off' : mode === 'all' ? 'All Tracks' : 'Single Track'}`);
    });

    dom.seekSlider.addEventListener('pointerdown', () => {
      engine.isSeeking = true;
    });
    dom.seekSlider.addEventListener('input', (e) => {
      engine.isSeeking = true;
      const val = Number(e.target.value);
      const dur = Number(dom.seekSlider.max) || 1;
      dom.timeCurrent.textContent = formatTime(val);
      visuals.setState({ progress: val / dur });
    });
    dom.seekSlider.addEventListener('change', (e) => {
      engine.seek(Number(e.target.value));
      engine.isSeeking = false;
    });
    dom.seekSlider.addEventListener('pointerup', () => {
      engine.isSeeking = false;
    });

    dom.volumeSlider.addEventListener('input', (e) => {
      engine.setVolume(Number(e.target.value));
    });
    dom.btnMute.addEventListener('click', () => {
      engine.toggleMute();
    });

    dom.playerLikeBtn.addEventListener('click', () => {
      if (!engine.currentTrack) return;
      toggleLike(engine.currentTrack.id);
    });

    dom.playerArtBtn.addEventListener('click', () => {
      if (engine.currentTrack) navigateTo('album-detail', engine.currentTrack.albumId);
    });
    dom.playerTitleBtn.addEventListener('click', () => {
      if (engine.currentTrack) navigateTo('album-detail', engine.currentTrack.albumId);
    });
    dom.playerArtistBtn.addEventListener('click', () => {
      if (engine.currentTrack) navigateTo('artist-detail', engine.currentTrack.artistId);
    });
  }

  function bindEngineEvents() {
    engine.addEventListener('trackchange', ({ detail }) => {
      const { track, peaks } = detail;
      const artist = artistById[track.artistId];
      const album = albumById[track.albumId];

      dom.playerArt.src = album.cover;
      dom.playerTitleBtn.textContent = track.title;
      dom.playerArtistBtn.textContent = artist.name;
      dom.drawerArt.src = album.cover;
      dom.drawerTitle.textContent = track.title;
      dom.drawerArtist.textContent = `${artist.name} • ${album.title}`;
      dom.drawerSpec.textContent = `${track.genre} • ${track.synth.bpm} BPM • WAV`;

      dom.timeCurrent.textContent = '0:00';
      dom.timeDuration.textContent = formatTime(track.durationSec);
      dom.seekSlider.max = track.durationSec;
      dom.seekSlider.value = 0;

      visuals.setPeaks(peaks);
      visuals.setState({ progress: 0 });

      updatePlayerLikeState();
      renderQueueList();
      highlightActiveTrackRows();
    });

    engine.addEventListener('loadedmetadata', ({ detail }) => {
      const dur = Number.isFinite(detail.duration) ? detail.duration : 0;
      dom.seekSlider.max = dur || 1;
      dom.timeDuration.textContent = formatTime(dur);
      dom.telDuration.textContent = `${dur.toFixed(2)}s`;
      dom.telReady.textContent = String(detail.readyState);
      logTelemetry('loadedmetadata', `duration=${dur.toFixed(2)}s`, 'ev-meta');
    });

    engine.addEventListener('timeupdate', ({ detail }) => {
      const { currentTime, duration, isSeeking } = detail;
      dom.telTime.textContent = `${currentTime.toFixed(2)}s`;
      dom.telReady.textContent = String(engine.audio.readyState);

      if (!isSeeking) {
        dom.seekSlider.value = currentTime;
        dom.timeCurrent.textContent = formatTime(currentTime);
        const progress = duration > 0 ? currentTime / duration : 0;
        visuals.setState({ progress });
      }
    });

    engine.addEventListener('ended', ({ detail }) => {
      logTelemetry('ended', `${detail.track ? detail.track.title : 'track'} (repeat=${detail.repeat})`, 'ev-end');
    });

    engine.addEventListener('play', ({ detail }) => {
      setPlayingUI(true);
      logTelemetry('play', detail.track ? detail.track.title : '');
    });

    engine.addEventListener('pause', ({ detail }) => {
      setPlayingUI(false);
      logTelemetry('pause', detail.track ? detail.track.title : '');
    });

    engine.addEventListener('volumechange', ({ detail }) => {
      updateVolumeUI(detail.volume, detail.muted);
      logTelemetry('volumechange', `vol=${detail.volume.toFixed(2)} muted=${detail.muted}`);
    });

    engine.addEventListener('seeked', ({ detail }) => {
      logTelemetry('seeked', `currentTime=${detail.currentTime.toFixed(2)}s`);
    });

    engine.addEventListener('queuechange', () => {
      renderQueueList();
    });

    engine.addEventListener('playblocked', () => {
      showToast('Click Play to start audio playback');
    });
  }

  function bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        engine.togglePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        engine.seek(engine.audio.currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        engine.seek(engine.audio.currentTime - 5);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        engine.setVolume(engine.audio.volume + 0.08);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        engine.setVolume(engine.audio.volume - 0.08);
      } else if (e.key === 'm' || e.key === 'M') {
        engine.toggleMute();
      } else if (e.key === 'n' || e.key === 'N') {
        engine.next();
      } else if (e.key === 'p' || e.key === 'P') {
        engine.prev();
      }
    });
  }

  function setPlayingUI(isPlaying) {
    dom.iconPlay.classList.toggle('hidden', isPlaying);
    dom.iconPause.classList.toggle('hidden', !isPlaying);
    dom.btnPlayPause.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    dom.playerArtEq.classList.toggle('hidden', !isPlaying);
    dom.visualizerState.textContent = isPlaying ? 'STREAMING' : 'PAUSED';
    visuals.setState({ isPlaying });
    highlightActiveTrackRows();
  }

  function updateVolumeUI(volume, muted) {
    const effective = muted ? 0 : volume;
    const pct = Math.round(effective * 100);
    dom.volumeSlider.value = effective;
    dom.volumeSlider.style.setProperty('--vol-pct', `${pct}%`);
    dom.volumePct.textContent = `${pct}%`;
    dom.telVolume.textContent = effective.toFixed(2);
    dom.iconVolHigh.classList.toggle('hidden', effective === 0);
    dom.iconVolMuted.classList.toggle('hidden', effective > 0);
    if (visuals) visuals.setState({ volume: effective });
  }

  function updatePlayerLikeState() {
    const track = engine.currentTrack;
    const liked = track ? state.likedIds.has(track.id) : false;
    dom.playerLikeBtn.classList.toggle('liked', liked);
  }

  function toggleLike(trackId) {
    if (state.likedIds.has(trackId)) {
      state.likedIds.delete(trackId);
      showToast('Removed from Liked Tracks');
    } else {
      state.likedIds.add(trackId);
      showToast('Saved to Liked Tracks');
    }
    saveLikedIds();
    updateLikedBadge();
    updatePlayerLikeState();
    if (state.view === 'liked') {
      renderCurrentView();
    } else {
      document.querySelectorAll(`.track-like-btn[data-track-id="${trackId}"]`).forEach((btn) => {
        btn.classList.toggle('liked', state.likedIds.has(trackId));
      });
    }
  }

  function updateLikedBadge() {
    dom.likedCountBadge.textContent = String(state.likedIds.size);
  }

  function navigateTo(view, detailId = null) {
    state.view = view;
    state.detailId = detailId;

    const navMap = {
      discover: 'discover',
      albums: 'albums',
      'album-detail': 'albums',
      playlists: 'playlists',
      'playlist-detail': 'playlists',
      artists: 'artists',
      'artist-detail': 'artists',
      liked: 'liked',
    };
    const activeKey = navMap[view] || 'discover';
    document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
      el.classList.toggle('active', el.dataset.view === activeKey);
    });

    document.querySelectorAll('.sidebar-pl-btn').forEach((el) => {
      el.classList.toggle('active', view === 'playlist-detail' && el.dataset.plId === detailId);
    });

    renderCurrentView();
    dom.mainContent.scrollTop = 0;
  }

  function renderSidebarPlaylists() {
    dom.sidebarPlaylistLinks.innerHTML = PLAYLISTS.map(
      (pl) => `
        <button class="sidebar-pl-btn" data-pl-id="${pl.id}">
          <img src="${pl.cover}" alt="" />
          <span>${escapeHtml(pl.title)}</span>
        </button>
      `
    ).join('');

    dom.sidebarPlaylistLinks.querySelectorAll('.sidebar-pl-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo('playlist-detail', btn.dataset.plId);
        closeMobileSidebar();
      });
    });
  }

  function filterTracks(list) {
    const q = state.searchQuery.toLowerCase();
    return list.filter((trk) => {
      const artist = artistById[trk.artistId];
      const album = albumById[trk.albumId];
      const genreMatch = state.selectedGenre === 'All' || trk.genre === state.selectedGenre;
      if (!genreMatch) return false;
      if (!q) return true;
      return (
        trk.title.toLowerCase().includes(q) ||
        artist.name.toLowerCase().includes(q) ||
        album.title.toLowerCase().includes(q) ||
        trk.genre.toLowerCase().includes(q)
      );
    });
  }

  function filterAlbums(list) {
    const q = state.searchQuery.toLowerCase();
    return list.filter((alb) => {
      const artist = artistById[alb.artistId];
      const genreMatch = state.selectedGenre === 'All' || alb.genre === state.selectedGenre;
      if (!genreMatch) return false;
      if (!q) return true;
      return alb.title.toLowerCase().includes(q) || artist.name.toLowerCase().includes(q) || alb.genre.toLowerCase().includes(q);
    });
  }

  function filterPlaylists(list) {
    const q = state.searchQuery.toLowerCase();
    return list.filter((pl) => {
      const tracks = pl.trackIds.map((id) => trackById[id]).filter(Boolean);
      const genreMatch =
        state.selectedGenre === 'All' || tracks.some((t) => t.genre === state.selectedGenre);
      if (!genreMatch) return false;
      if (!q) return true;
      return (
        pl.title.toLowerCase().includes(q) ||
        pl.mood.toLowerCase().includes(q) ||
        pl.description.toLowerCase().includes(q)
      );
    });
  }

  function filterArtists(list) {
    const q = state.searchQuery.toLowerCase();
    return list.filter((art) => {
      const genreMatch = state.selectedGenre === 'All' || art.genre === state.selectedGenre;
      if (!genreMatch) return false;
      if (!q) return true;
      return art.name.toLowerCase().includes(q) || art.genre.toLowerCase().includes(q) || art.location.toLowerCase().includes(q);
    });
  }

  function renderCurrentView() {
    switch (state.view) {
      case 'discover':
        renderDiscover();
        break;
      case 'albums':
        renderAlbumsPage();
        break;
      case 'album-detail':
        renderAlbumDetail(state.detailId);
        break;
      case 'playlists':
        renderPlaylistsPage();
        break;
      case 'playlist-detail':
        renderPlaylistDetail(state.detailId);
        break;
      case 'artists':
        renderArtistsPage();
        break;
      case 'artist-detail':
        renderArtistDetail(state.detailId);
        break;
      case 'liked':
        renderLikedPage();
        break;
      default:
        renderDiscover();
    }
    bindDynamicInteractions();
    highlightActiveTrackRows();
  }

  function renderDiscover() {
    const featured = PLAYLISTS[0];
    const playlists = filterPlaylists(PLAYLISTS);
    const albums = filterAlbums(ALBUMS);
    const artists = filterArtists(ARTISTS);
    const tracks = filterTracks(TRACKS).slice(0, 8);
    const isFiltering = Boolean(state.searchQuery || state.selectedGenre !== 'All');

    dom.mainContent.innerHTML = `
      ${!isFiltering ? `
        <section class="hero-banner">
          <img class="hero-art" src="${featured.cover}" alt="${escapeHtml(featured.title)}" />
          <div>
            <span class="hero-kicker">Featured Curated Playlist</span>
            <h1 class="hero-title">${escapeHtml(featured.title)}</h1>
            <p class="hero-desc">${escapeHtml(featured.description)}</p>
            <div class="hero-actions">
              <button class="btn-primary" data-play-playlist="${featured.id}">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                <span>Play Playlist</span>
              </button>
              <button class="btn-secondary" data-open-playlist="${featured.id}">
                <span>Explore Tracks (${featured.trackIds.length})</span>
              </button>
            </div>
          </div>
        </section>
      ` : ''}

      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">Curated Playlists</h2>
            <p class="section-subtitle">Handcrafted mixes tuned by mood and tempo</p>
          </div>
          <button class="link-btn" data-nav="playlists">View all</button>
        </div>
        ${playlists.length ? `<div class="card-grid">${playlists.map(renderPlaylistCard).join('')}</div>` : renderEmpty('No matching playlists')}
      </section>

      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">Featured Albums</h2>
            <p class="section-subtitle">Studio releases with real-time waveform telemetry</p>
          </div>
          <button class="link-btn" data-nav="albums">View all</button>
        </div>
        ${albums.length ? `<div class="card-grid">${albums.map(renderAlbumCard).join('')}</div>` : renderEmpty('No matching albums')}
      </section>

      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">Trending Tracks</h2>
            <p class="section-subtitle">Click any track to stream and inspect its live waveform</p>
          </div>
        </div>
        ${tracks.length ? renderTrackTable(tracks, 'all-filtered') : renderEmpty('No matching tracks')}
      </section>

      <section class="section-block">
        <div class="section-header">
          <div>
            <h2 class="section-title">Artist Profiles</h2>
            <p class="section-subtitle">Producers, composers, and electronic performers</p>
          </div>
          <button class="link-btn" data-nav="artists">View all</button>
        </div>
        ${artists.length ? `<div class="card-grid">${artists.map(renderArtistCard).join('')}</div>` : renderEmpty('No matching artists')}
      </section>
    `;
  }

  function renderAlbumsPage() {
    const albums = filterAlbums(ALBUMS);
    dom.mainContent.innerHTML = `
      <section class="section-block">
        <div class="section-header">
          <div>
            <h1 class="section-title">Albums</h1>
            <p class="section-subtitle">${albums.length} studio releases available to stream</p>
          </div>
        </div>
        ${albums.length ? `<div class="card-grid">${albums.map(renderAlbumCard).join('')}</div>` : renderEmpty('No albums match your filter')}
      </section>
    `;
  }

  function renderPlaylistsPage() {
    const playlists = filterPlaylists(PLAYLISTS);
    dom.mainContent.innerHTML = `
      <section class="section-block">
        <div class="section-header">
          <div>
            <h1 class="section-title">Curated Playlists</h1>
            <p class="section-subtitle">${playlists.length} editorial collections</p>
          </div>
        </div>
        ${playlists.length ? `<div class="card-grid">${playlists.map(renderPlaylistCard).join('')}</div>` : renderEmpty('No playlists match your filter')}
      </section>
    `;
  }

  function renderArtistsPage() {
    const artists = filterArtists(ARTISTS);
    dom.mainContent.innerHTML = `
      <section class="section-block">
        <div class="section-header">
          <div>
            <h1 class="section-title">Artists</h1>
            <p class="section-subtitle">${artists.length} featured creators on SONORA</p>
          </div>
        </div>
        ${artists.length ? `<div class="card-grid">${artists.map(renderArtistCard).join('')}</div>` : renderEmpty('No artists match your filter')}
      </section>
    `;
  }

  function renderLikedPage() {
    const likedTracks = filterTracks(TRACKS.filter((t) => state.likedIds.has(t.id)));
    dom.mainContent.innerHTML = `
      <section class="detail-header">
        <div class="detail-cover" style="background: linear-gradient(135deg, #ff6b4a, #7c3aed); display:grid; place-items:center;">
          <svg viewBox="0 0 24 24" width="72" height="72" fill="#ffffff"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
        </div>
        <div>
          <span class="detail-type">Personal Library</span>
          <h1 class="detail-title">Liked Tracks</h1>
          <div class="detail-meta-row">
            <span>${likedTracks.length} saved tracks</span>
          </div>
          ${likedTracks.length ? `
            <button class="btn-primary" data-play-liked="true">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              <span>Play Liked Tracks</span>
            </button>
          ` : ''}
        </div>
      </section>
      ${likedTracks.length ? renderTrackTable(likedTracks, 'liked') : renderEmpty('You have no liked tracks matching this filter. Click the heart icon on any track to save it.')}
    `;
  }

  function renderAlbumDetail(albumId) {
    const album = albumById[albumId] || ALBUMS[0];
    const artist = artistById[album.artistId];
    const tracks = TRACKS.filter((t) => t.albumId === album.id);
    const totalSec = tracks.reduce((acc, t) => acc + t.durationSec, 0);

    dom.mainContent.innerHTML = `
      <button class="back-crumb" data-nav="albums">&larr; Back to Albums</button>
      <section class="detail-header">
        <img class="detail-cover" src="${album.cover}" alt="${escapeHtml(album.title)}" />
        <div>
          <span class="detail-type">Album • ${escapeHtml(album.genre)}</span>
          <h1 class="detail-title">${escapeHtml(album.title)}</h1>
          <p class="detail-bio">${escapeHtml(album.description)}</p>
          <div class="detail-meta-row">
            <button class="link-btn" data-open-artist="${artist.id}">${escapeHtml(artist.name)}</button>
            <span>•</span>
            <span>${album.year}</span>
            <span>•</span>
            <span>${tracks.length} tracks, ${formatTime(totalSec)}</span>
          </div>
          <div class="hero-actions">
            <button class="btn-primary" data-play-album="${album.id}">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              <span>Play Album</span>
            </button>
            <button class="btn-secondary" data-open-artist="${artist.id}">Artist Profile</button>
          </div>
        </div>
      </section>
      ${renderTrackTable(tracks, `album:${album.id}`)}
    `;
  }

  function renderPlaylistDetail(playlistId) {
    const pl = playlistById[playlistId] || PLAYLISTS[0];
    const tracks = pl.trackIds.map((id) => trackById[id]).filter(Boolean);
    const totalSec = tracks.reduce((acc, t) => acc + t.durationSec, 0);

    dom.mainContent.innerHTML = `
      <button class="back-crumb" data-nav="playlists">&larr; Back to Playlists</button>
      <section class="detail-header">
        <img class="detail-cover" src="${pl.cover}" alt="${escapeHtml(pl.title)}" />
        <div>
          <span class="detail-type">Curated Playlist</span>
          <h1 class="detail-title">${escapeHtml(pl.title)}</h1>
          <p class="detail-bio">${escapeHtml(pl.description)}</p>
          <div class="detail-meta-row">
            <span>Curated by <strong>${escapeHtml(pl.curator)}</strong></span>
            <span>•</span>
            <span>${escapeHtml(pl.mood)}</span>
            <span>•</span>
            <span>${tracks.length} tracks, ${formatTime(totalSec)}</span>
          </div>
          <button class="btn-primary" data-play-playlist="${pl.id}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            <span>Play All</span>
          </button>
        </div>
      </section>
      ${renderTrackTable(tracks, `playlist:${pl.id}`)}
    `;
  }

  function renderArtistDetail(artistId) {
    const artist = artistById[artistId] || ARTISTS[0];
    const artistAlbums = ALBUMS.filter((a) => a.artistId === artist.id);
    const artistTracks = TRACKS.filter((t) => t.artistId === artist.id);

    dom.mainContent.innerHTML = `
      <button class="back-crumb" data-nav="artists">&larr; Back to Artists</button>
      <section class="detail-header">
        <img class="detail-cover is-artist" src="${artist.avatar}" alt="${escapeHtml(artist.name)}" />
        <div>
          ${artist.verified ? `<span class="verified-badge">&#10003; Verified Artist</span>` : `<span class="detail-type">Independent Artist</span>`}
          <h1 class="detail-title">${escapeHtml(artist.name)}</h1>
          <p class="detail-bio">${escapeHtml(artist.bio)}</p>
          <div class="detail-meta-row">
            <span>${artist.monthlyListeners} monthly listeners</span>
            <span>•</span>
            <span>${escapeHtml(artist.location)}</span>
            <span>•</span>
            <span>${escapeHtml(artist.genre)}</span>
          </div>
          <button class="btn-primary" data-play-artist="${artist.id}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
            <span>Play Top Tracks</span>
          </button>
        </div>
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">Popular Tracks</h2>
        </div>
        ${renderTrackTable(artistTracks, `artist:${artist.id}`)}
      </section>

      <section class="section-block">
        <div class="section-header">
          <h2 class="section-title">Discography</h2>
        </div>
        <div class="card-grid">${artistAlbums.map(renderAlbumCard).join('')}</div>
      </section>
    `;
  }

  function renderAlbumCard(album) {
    const artist = artistById[album.artistId];
    const trackCount = TRACKS.filter((t) => t.albumId === album.id).length;
    return `
      <article class="media-card" data-open-album="${album.id}">
        <div class="card-art-wrap">
          <img src="${album.cover}" alt="${escapeHtml(album.title)}" loading="lazy" />
          <button class="card-play-fab" data-play-album="${album.id}" aria-label="Play ${escapeHtml(album.title)}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>
          </button>
        </div>
        <h3 class="card-title">${escapeHtml(album.title)}</h3>
        <p class="card-meta">${escapeHtml(artist.name)}</p>
        <p class="card-sub">${album.year} • ${trackCount} tracks</p>
      </article>
    `;
  }

  function renderPlaylistCard(pl) {
    return `
      <article class="media-card" data-open-playlist="${pl.id}">
        <div class="card-art-wrap">
          <img src="${pl.cover}" alt="${escapeHtml(pl.title)}" loading="lazy" />
          <button class="card-play-fab" data-play-playlist="${pl.id}" aria-label="Play ${escapeHtml(pl.title)}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>
          </button>
        </div>
        <h3 class="card-title">${escapeHtml(pl.title)}</h3>
        <p class="card-meta">${escapeHtml(pl.mood)}</p>
        <p class="card-sub">${pl.trackIds.length} tracks • ${escapeHtml(pl.curator)}</p>
      </article>
    `;
  }

  function renderArtistCard(artist) {
    return `
      <article class="media-card" data-open-artist="${artist.id}">
        <div class="card-art-wrap is-artist">
          <img src="${artist.avatar}" alt="${escapeHtml(artist.name)}" loading="lazy" />
          <button class="card-play-fab" data-play-artist="${artist.id}" aria-label="Play ${escapeHtml(artist.name)}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="7 4 19 12 7 20 7 4"/></svg>
          </button>
        </div>
        <h3 class="card-title">${escapeHtml(artist.name)}</h3>
        <p class="card-meta">${escapeHtml(artist.genre)}</p>
        <p class="card-sub">${artist.monthlyListeners} listeners</p>
      </article>
    `;
  }

  function renderTrackTable(tracks, contextKey) {
    return `
      <div class="track-table" data-context="${contextKey}">
        ${tracks
          .map((trk, idx) => {
            const artist = artistById[trk.artistId];
            const album = albumById[trk.albumId];
            const liked = state.likedIds.has(trk.id);
            return `
              <div class="track-row" data-track-id="${trk.id}" data-track-index="${idx}">
                <div class="track-idx">
                  <span class="idx-num">${idx + 1}</span>
                  <button class="idx-play" data-play-track="${trk.id}" data-context="${contextKey}" aria-label="Play ${escapeHtml(trk.title)}">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
                  </button>
                </div>
                <img class="track-thumb" src="${album.cover}" alt="" loading="lazy" />
                <div class="track-main">
                  <span class="track-name">${escapeHtml(trk.title)}</span>
                  <button class="track-sub-artist" data-open-artist="${artist.id}">${escapeHtml(artist.name)}</button>
                </div>
                <button class="track-album-link" data-open-album="${album.id}">${escapeHtml(album.title)}</button>
                <span class="track-genre-tag">${escapeHtml(trk.genre)}</span>
                <div class="track-actions">
                  <button class="icon-btn like-btn track-like-btn ${liked ? 'liked' : ''}" data-track-id="${trk.id}" title="Like track" aria-label="Like track">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
                  </button>
                  <span class="track-dur">${formatTime(trk.durationSec)}</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function bindDynamicInteractions() {
    const root = dom.mainContent;

    root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => navigateTo(el.dataset.nav));
    });

    root.querySelectorAll('[data-play-album]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tracks = TRACKS.filter((t) => t.albumId === btn.dataset.playAlbum);
        engine.setQueue(tracks, 0, true);
      });
    });

    root.querySelectorAll('[data-play-playlist]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pl = playlistById[btn.dataset.playPlaylist];
        if (!pl) return;
        const tracks = pl.trackIds.map((id) => trackById[id]).filter(Boolean);
        engine.setQueue(tracks, 0, true);
      });
    });

    root.querySelectorAll('[data-play-artist]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tracks = TRACKS.filter((t) => t.artistId === btn.dataset.playArtist);
        engine.setQueue(tracks, 0, true);
      });
    });

    root.querySelectorAll('[data-play-liked]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tracks = TRACKS.filter((t) => state.likedIds.has(t.id));
        engine.setQueue(tracks, 0, true);
      });
    });

    root.querySelectorAll('[data-open-album]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button[data-play-album]')) return;
        navigateTo('album-detail', el.dataset.openAlbum);
      });
    });

    root.querySelectorAll('[data-open-playlist]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button[data-play-playlist]')) return;
        navigateTo('playlist-detail', el.dataset.openPlaylist);
      });
    });

    root.querySelectorAll('[data-open-artist]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button[data-play-artist]')) return;
        e.stopPropagation();
        navigateTo('artist-detail', el.dataset.openArtist);
      });
    });

    root.querySelectorAll('.track-like-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleLike(btn.dataset.trackId);
      });
    });

    root.querySelectorAll('.track-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.track-like-btn, .track-sub-artist, .track-album-link')) return;
        const trackId = row.dataset.trackId;
        const table = row.closest('.track-table');
        const contextTracks = resolveContextTracks(table && table.dataset.context);
        const startIndex = Math.max(0, contextTracks.findIndex((t) => t.id === trackId));

        if (engine.currentTrack && engine.currentTrack.id === trackId) {
          engine.togglePlayPause();
        } else {
          visuals.setPeaks(getPreviewPeaks(contextTracks[startIndex]));
          engine.setQueue(contextTracks, startIndex, true);
        }
      });
    });
  }

  function resolveContextTracks(contextKey) {
    if (!contextKey) return TRACKS;
    if (contextKey === 'liked') return TRACKS.filter((t) => state.likedIds.has(t.id));
    if (contextKey === 'all-filtered') return filterTracks(TRACKS);
    if (contextKey.startsWith('album:')) {
      const id = contextKey.slice(6);
      return TRACKS.filter((t) => t.albumId === id);
    }
    if (contextKey.startsWith('playlist:')) {
      const id = contextKey.slice(9);
      const pl = playlistById[id];
      return pl ? pl.trackIds.map((tid) => trackById[tid]).filter(Boolean) : TRACKS;
    }
    if (contextKey.startsWith('artist:')) {
      const id = contextKey.slice(7);
      return TRACKS.filter((t) => t.artistId === id);
    }
    return TRACKS;
  }

  function highlightActiveTrackRows() {
    const activeId = engine.currentTrack && engine.currentTrack.id;
    document.querySelectorAll('.track-row').forEach((row) => {
      row.classList.toggle('active', row.dataset.trackId === activeId);
    });
  }

  function renderQueueList() {
    const q = engine.queue;
    dom.queueCount.textContent = `${q.length} track${q.length === 1 ? '' : 's'}`;
    dom.queueList.innerHTML = q
      .map((trk, idx) => {
        const artist = artistById[trk.artistId];
        const album = albumById[trk.albumId];
        const active = idx === engine.currentIndex;
        return `
          <button class="queue-item ${active ? 'active' : ''}" data-queue-index="${idx}">
            <img src="${album.cover}" alt="" />
            <div class="queue-item-info">
              <span class="queue-item-title">${escapeHtml(trk.title)}</span>
              <span class="queue-item-artist">${escapeHtml(artist.name)} • ${formatTime(trk.durationSec)}</span>
            </div>
          </button>
        `;
      })
      .join('');

    dom.queueList.querySelectorAll('.queue-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        engine.loadIndex(Number(btn.dataset.queueIndex), true);
      });
    });
  }

  function logTelemetry(eventName, detail, cls = '') {
    if (!dom.telemetryLog) return;
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    entry.innerHTML = `<span>[${ts}]</span><span class="log-ev ${cls}">${eventName}</span><span>${escapeHtml(detail)}</span>`;
    dom.telemetryLog.prepend(entry);
    while (dom.telemetryLog.children.length > 40) {
      dom.telemetryLog.removeChild(dom.telemetryLog.lastChild);
    }
  }

  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, 2200);
  }

  function renderEmpty(msg) {
    return `<div class="empty-state">${escapeHtml(msg)}</div>`;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
