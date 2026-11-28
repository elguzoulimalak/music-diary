/**
 * Album cover generated in CSS from a stable id (the project id):
 * the same project always gets the same colours and the same pattern,
 * without storing any image.
 */
export interface Cover {
  /** CSS custom properties read by the .cover styles. */
  style: Record<string, string>;
  /** One of the 4 patterns: rings, stripes, grid or waves. */
  pattern: 'rings' | 'stripes' | 'grid' | 'waves';
}

const PATTERNS: Cover['pattern'][] = ['rings', 'stripes', 'grid', 'waves'];

/** Small string hash (FNV-1a, 32 bits): stable and fast, not for security. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function coverFor(id: string): Cover {
  const h = hashString(id);
  const hue = h % 360;
  return {
    style: {
      '--h1': String(hue),
      '--h2': String((hue + 40 + ((h >>> 9) % 120)) % 360),
      '--angle': `${(h >>> 3) % 180}deg`,
      '--x': `${20 + ((h >>> 12) % 60)}%`,
      '--y': `${20 + ((h >>> 18) % 60)}%`,
    },
    pattern: PATTERNS[(h >>> 24) % PATTERNS.length],
  };
}

/**
 * Decorative waveform for a version « clip »: `count` bar heights (20 to 100 %),
 * always the same for the same id. It is not computed from the audio.
 */
export function waveform(id: string, count = 28): number[] {
  let h = hashString(id) || 1;
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    // xorshift: a new pseudo-random number at each step, from the stable seed.
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    const envelope = Math.sin((Math.PI * (i + 0.5)) / count); // louder in the middle
    bars.push(Math.round(20 + 80 * envelope * (0.45 + 0.55 * ((h % 1000) / 1000))));
  }
  return bars;
}
