import blink from '../assets/geovanna/blink.png';
import fistPump from '../assets/geovanna/fist-pump.png';
import homeworkCheer from '../assets/geovanna/homework-cheer.png';
import reading from '../assets/geovanna/reading.png';
import stopwatch from '../assets/geovanna/stopwatch.png';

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
