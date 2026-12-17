const assert = require('node:assert/strict');

function reachable(roots, exits) {
  const seen = new Set(roots);
  for (const id of seen) for (const next of exits(id)) seen.add(next);
  return seen;
}

module.exports = function checkNetwork(paths, urban, active, start, laneWidth) {
  const parents = paths.map(() => []);
  assert(active.has(start), 'Missing summit approach');
  for (const id of active) {
    const p = paths[id];
    assert(p?.id === id && Number.isFinite(p.length) && p.length > 0, 'Invalid lane ' + id);
    assert(p.succ.length, 'No exit from ' + p.edgeId + ' #' + id);
    for (const next of p.succ) {
      const link = p.edgeId + ' #' + id + ' -> #' + next;
      assert(active.has(next), 'Inactive or missing exit ' + link);
      const q = paths[next];
      const portal = (id < urban) !== (next < urban);
      const gap = Math.hypot(p.xs.at(-1) - q.xs[0], p.zs.at(-1) - q.zs[0]);
      const height = Math.abs(p.ys.at(-1) - q.ys[0]);
      const alignment = Math.cos(p.angle.at(-1) - q.angle[0]);
      // The mountain and town use different lane centres at the summit.
      assert(gap <= (portal ? 1.2 : .01) && height <= (portal ? .05 : .01),
        'Discontinuous join ' + link + ' gap=' + gap + ' height=' + height);
      assert(alignment >= (portal ? Math.cos(Math.PI/60) : id < urban ? .9999 : Math.cos(Math.PI/12)),
        'Heading discontinuity ' + link + ' degrees=' + Math.acos(alignment)*180/Math.PI);
      parents[next].push(id);
    }
  }
  // Widenings outside toll plazas add an outer lane by lateral entry, without a turn edge.
  const outbound = reachable([start], id => paths[id].succ);
  for (const id of active) {
    const p = paths[id], slot = p.laneSlot;
    if (id < urban || parents[id].length || !slot || slot.fromLeft !== slot.count - 1) continue;
    const adjacent = paths.some(q => outbound.has(q.id) && q.laneSlot?.fromLeft === slot.fromLeft - 1 &&
      q.laneSlot.count === slot.count && Math.cos(q.angle[0] - p.angle[0]) > .99 &&
      Math.abs(q.ys[0] - p.ys[0]) < .5 &&
      Math.abs(Math.hypot(q.xs[0] - p.xs[0], q.zs[0] - p.zs[0]) - laneWidth) < .1);
    if (adjacent) for (const next of reachable([id], n => paths[n].succ)) outbound.add(next);
  }
  const inbound = reachable([start], id => parents[id]);
  for (const id of active) {
    const p = paths[id];
    assert(inbound.has(id), 'Cannot reach summit from ' + p.edgeId + ' #' + id);
    assert(outbound.has(id), 'Unreachable from summit ' + p.edgeId + ' #' + id);
  }
  console.log('Connected pursuit paths:', active.size);
};
