import blink from '../assets/geovanna/blink.webp';
import fistPump from '../assets/geovanna/fist-pump.webp';
import homeworkCheer from '../assets/geovanna/homework-cheer.webp';
import reading from '../assets/geovanna/reading.webp';
import stopwatch from '../assets/geovanna/stopwatch.webp';

export type GeovannaPose = 'idle' | 'reading' | 'away' | 'page' | 'list';

const sprites: Record<GeovannaPose, string> = {
  idle: reading,
  reading,
  away: stopwatch,
  page: fistPump,
  list: homeworkCheer,
};

export function preloadGeovannaPoses() {
  for (const src of [blink, stopwatch, fistPump, homeworkCheer]) {
    const image = new Image();
    image.src = src;
  }
}

export function GeovannaSprite({ pose }: { pose: GeovannaPose }) {
  return (
    <span className="geo-sprite" data-pose={pose} aria-hidden="true">
      <img className="geo-sprite-main" src={sprites[pose]} alt="" draggable={false} />
      {pose === 'reading' && <img className="geo-sprite-blink" src={blink} alt="" draggable={false} />}
    </span>
  );
}
