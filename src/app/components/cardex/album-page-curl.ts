export const ALBUM_CURL_STRIPS = 12;
export const ALBUM_CURL_DURATION = 720;

interface Point {
  x: number;
  y: number;
  depth: number;
}

interface CurlStrip {
  transform: string;
  back: boolean;
  depth: number;
  leftShade: number;
  rightShade: number;
}

function smoothStep(t: number): number {
  const value = Math.max(0, Math.min(1, t));
  return value * value * (3 - 2 * value);
}

function projectStrip(topLeft: Point, topRight: Point, bottomRight: Point, bottomLeft: Point, width: number, height: number): string {
  const leftHeight = bottomLeft.y - topLeft.y;
  const rightHeight = bottomRight.y - topRight.y;
  const scale = leftHeight / rightHeight;
  // Project along the width only so adjacent strips share the same vertical edge at every height.
  return `matrix3d(${[
    (topRight.x * scale - topLeft.x) / width, (topRight.y * scale - topLeft.y) / width, 0, (scale - 1) / width,
    0, leftHeight / height, 0, 0,
    0, 0, 1, 0,
    topLeft.x, topLeft.y, 0, 1,
  ].join(',')})`;
}

function curlAngle(singlePage: boolean, progress: number): (position: number) => number {
  const turn = smoothStep((progress - .14) / .86);
  const rotation = turn * (singlePage ? Math.PI * .49 : Math.PI);
  const bend = Math.sin(Math.PI * turn) * (singlePage ? 1.1 : 1.5);
  return position => Math.max(0, rotation + bend * (position - .28));
}

export function albumDragProgress(distance: number, width: number, singlePage: boolean): number {
  if (distance <= 0) return 0;
  const stripWidth = width / ALBUM_CURL_STRIPS;
  const perspective = Math.max(1450, 2.6 * width);
  const center = singlePage ? width / 2 : 0;
  let min = 0;
  let max = 1;
  for (let sample = 0; sample < 10; sample++) {
    const progress = (min + max) / 2;
    const angleAt = curlAngle(singlePage, progress);
    let edge = 0;
    let depth = 0;
    for (let index = 0; index < ALBUM_CURL_STRIPS; index++) {
      const angle = angleAt((index + .5) / ALBUM_CURL_STRIPS);
      edge += stripWidth * Math.cos(angle);
      depth += stripWidth * Math.sin(angle);
    }
    const projectedEdge = center + (edge - center) * perspective / (perspective - depth);
    if (width - projectedEdge < distance) min = progress;
    else max = progress;
  }
  return (min + max) / 2;
}

export function albumCurlFrame(width: number, height: number, direction: -1 | 1, singlePage: boolean, progress: number, lift?: number): CurlStrip[] {
  const stripWidth = width / ALBUM_CURL_STRIPS;
  const corner = lift ?? Math.sin(Math.PI * Math.min(progress / .37, 1)) ** 2;
  const hinge = singlePage ? (direction > 0 ? 0 : width) : width;
  const centerX = singlePage ? width / 2 : width;
  const perspective = Math.max(1450, 2.6 * width);
  let topX = hinge;
  let topDepth = 0;
  let bottomDepth = 0;
  let top: Point = { x: hinge, y: 0, depth: 0 };
  let bottom: Point = { x: hinge, y: height, depth: 0 };
  const strips: CurlStrip[] = [];
  const angleAt = curlAngle(singlePage, progress);
  const shadeAt = (position: number) => .29 * Math.abs(Math.sin(angleAt(position) + .62 * corner * position ** 3));

  for (let index = 0; index < ALBUM_CURL_STRIPS; index++) {
    const midpoint = (index + .5) / ALBUM_CURL_STRIPS;
    const edge = (index + 1) / ALBUM_CURL_STRIPS;
    const topAngle = angleAt(midpoint);
    const bottomAngle = topAngle + 1.24 * corner * midpoint ** 3;
    topX += direction * stripWidth * Math.cos(topAngle);
    topDepth += stripWidth * Math.sin(topAngle);
    bottomDepth += stripWidth * Math.sin(bottomAngle);

    const topScale = perspective / (perspective - topDepth);
    const bottomScale = perspective / (perspective - bottomDepth);
    const lift = corner * edge ** 4 * Math.min(.23 * height, .27 * width);
    const nextTop = { x: centerX + (topX - centerX) * topScale, y: height * (1 - topScale) / 2, depth: topDepth };
    const nextBottom = {
      x: nextTop.x,
      y: height / 2 + (height / 2 - lift) * bottomScale,
      depth: bottomDepth,
    };
    const travel = direction * (nextTop.x - top.x);
    const back = travel < 0;
    const reverse = (direction < 0) !== back;
    const canPaint = Math.abs(travel) > .325 && (!back || !singlePage);
    const transform = canPaint ? (
      reverse
        ? projectStrip(nextTop, top, bottom, nextBottom, stripWidth, height)
        : projectStrip(top, nextTop, nextBottom, bottom, stripWidth, height)
    ) : '';

    const innerShade = shadeAt(index / ALBUM_CURL_STRIPS);
    const outerShade = shadeAt(edge);
    strips.push({
      transform,
      back,
      depth: Math.round((top.depth + nextTop.depth + bottom.depth + nextBottom.depth) * 5),
      leftShade: reverse ? outerShade : innerShade,
      rightShade: reverse ? innerShade : outerShade,
    });
    top = nextTop;
    bottom = nextBottom;
  }

  return strips;
}
