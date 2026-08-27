import type { RosterMeta } from '../roster';
import { Character } from './Character';
import { useWander, type WanderBounds } from '../useWander';

interface AvatarProps {
  meta: RosterMeta;
  homeX: number;
  homeY: number;
  isWorking: boolean;
  bounds: WanderBounds;
  selected: boolean;
  onClick: () => void;
}

export function Avatar({ meta, homeX, homeY, isWorking, bounds, selected, onClick }: AvatarProps) {
  const { x, y, duration, facing } = useWander(homeX, homeY, isWorking, bounds);

  return (
    <div
      onClick={onClick}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: `translate(-50%, -100%) scaleX(${facing})`,
        transition: `left ${duration}s linear, top ${duration}s linear`,
        cursor: 'pointer',
        zIndex: 15,
        filter: selected ? 'drop-shadow(0 0 4px #e8a33d)' : undefined,
      }}
    >
      <Character sprite={meta.sprite} pixelSize={4} bobDelay={0} working={isWorking} wander={false} />
    </div>
  );
}
