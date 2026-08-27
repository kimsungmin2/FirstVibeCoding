interface CharacterProps {
  /** Filename under /sprites/urban/ (Kenney "RPG Urban Pack", CC0). */
  sprite: string;
  pixelSize?: number;
  bobDelay?: number;
  working?: boolean;
  /** Let the character pace side to side while idle. Disable in tight/fixed
   * boxes (e.g. a portrait) where the extra horizontal travel would clip. */
  wander?: boolean;
}

const TILE = 16;

// A real CC0 pixel-art character (Kenney "RPG Urban Pack") — just an <img>,
// no drawing or sheet math, one PNG per employee under public/sprites/urban.
export function Character({ sprite, pixelSize = 4, bobDelay = 0, working = true, wander = true }: CharacterProps) {
  const size = TILE * (pixelSize / 2);

  const anim = working ? 'dc-bob-fast' : wander ? 'dc-wander' : 'dc-bob';
  const duration = working ? 1.3 + bobDelay * 0.1 : wander ? 4.5 + bobDelay * 0.6 : 2.2 + bobDelay * 0.1;

  return (
    <div
      style={{
        width: size,
        height: size,
        animation: `${anim} ${duration}s ease-in-out infinite`,
        animationDelay: `${bobDelay}s`,
      }}
    >
      <img
        src={`/sprites/urban/${sprite}`}
        alt=""
        style={{ width: size, height: size, imageRendering: 'pixelated', display: 'block' }}
      />
    </div>
  );
}
