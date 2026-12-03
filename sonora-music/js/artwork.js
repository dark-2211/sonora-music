/**
 * Deterministic SVG cover art generator for albums, playlists, and artist portraits.
 */
(function (global) {
  const Sonora = (global.Sonora = global.Sonora || {});

  function generateArtworkUri({ title, subtitle = '', palette, motif = 'rings', shape = 'square' }) {
    const [c1, c2, c3] = palette;
    const uid = hashStr(`${title}-${motif}-${c1}`);
    const gradId = `g_${uid}`;
    const accentId = `a_${uid}`;

    let pattern = '';
    if (motif === 'rings') {
      pattern = `
        <circle cx="240" cy="80" r="130" fill="none" stroke="${c3}" stroke-opacity="0.35" stroke-width="22"/>
        <circle cx="240" cy="80" r="82" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="2"/>
        <circle cx="95" cy="235" r="95" fill="${c3}" fill-opacity="0.18"/>
      `;
    } else if (motif === 'waves') {
      pattern = `
        <path d="M0 190 Q80 140 160 190 T320 190 L320 320 L0 320 Z" fill="${c3}" fill-opacity="0.24"/>
        <path d="M0 225 Q80 175 160 225 T320 225 L320 320 L0 320 Z" fill="#ffffff" fill-opacity="0.12"/>
        <circle cx="235" cy="85" r="42" fill="${c3}" fill-opacity="0.45"/>
      `;
    } else if (motif === 'prism') {
      pattern = `
        <polygon points="160,36 278,240 42,240" fill="none" stroke="${c3}" stroke-width="3" stroke-opacity="0.75"/>
        <polygon points="160,74 246,222 74,222" fill="${c3}" fill-opacity="0.18"/>
        <line x1="20" y1="160" x2="145" y2="128" stroke="#ffffff" stroke-opacity="0.4" stroke-width="2"/>
        <line x1="175" y1="128" x2="300" y2="178" stroke="${c3}" stroke-opacity="0.75" stroke-width="4"/>
      `;
    } else if (motif === 'grid') {
      pattern = `
        <g stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5">
          <line x1="0" y1="200" x2="320" y2="200"/>
          <line x1="0" y1="230" x2="320" y2="230"/>
          <line x1="0" y1="265" x2="320" y2="265"/>
          <line x1="160" y1="170" x2="20" y2="320"/>
          <line x1="160" y1="170" x2="115" y2="320"/>
          <line x1="160" y1="170" x2="205" y2="320"/>
          <line x1="160" y1="170" x2="300" y2="320"/>
        </g>
        <circle cx="160" cy="116" r="56" fill="url(#${accentId})"/>
      `;
    } else if (motif === 'bars') {
      const heights = [48, 86, 128, 72, 144, 96, 62, 112];
      pattern = heights
        .map((h, i) => {
          const x = 44 + i * 30;
          const y = 210 - h;
          return `<rect x="${x}" y="${y}" width="16" height="${h}" rx="8" fill="${i % 2 === 0 ? c3 : '#ffffff'}" fill-opacity="${i % 2 === 0 ? '0.65' : '0.24'}"/>`;
        })
        .join('');
    } else {
      pattern = `
        <circle cx="160" cy="150" r="88" fill="${c3}" fill-opacity="0.22"/>
        <circle cx="160" cy="150" r="52" fill="none" stroke="#ffffff" stroke-opacity="0.32" stroke-width="2"/>
        <circle cx="160" cy="150" r="14" fill="${c3}"/>
      `;
    }

    const labelOverlay = shape === 'artist'
      ? ''
      : `
        <text x="24" y="274" fill="#ffffff" fill-opacity="0.92" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="700">${escapeXml(truncate(title, 22))}</text>
        <text x="24" y="296" fill="#ffffff" fill-opacity="0.62" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="500" letter-spacing="1.2">${escapeXml(truncate(subtitle.toUpperCase(), 30))}</text>
      `;

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${c1}"/>
            <stop offset="100%" stop-color="${c2}"/>
          </linearGradient>
          <linearGradient id="${accentId}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="${c3}"/>
            <stop offset="100%" stop-color="${c1}" stop-opacity="0.2"/>
          </linearGradient>
        </defs>
        <rect width="320" height="320" fill="url(#${gradId})"/>
        ${pattern}
        <rect y="220" width="320" height="100" fill="url(#${gradId})" fill-opacity="0.55"/>
        ${labelOverlay}
      </svg>
    `.trim();

    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function truncate(s, max) {
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  Sonora.generateArtworkUri = generateArtworkUri;
})(window);
