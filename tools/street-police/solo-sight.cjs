const assert = require('node:assert/strict');

module.exports = function sight({api, setup}, run) {
  const {police, player} = setup(0);
  const control = setup(0).police.sense;
  const terrain = setup(0).police;
  terrain.deps.city.collideBuildings = () => null;
  const car = new api.Vehicle('police','interceptor',0);
  const pilot = [{car,seenAge:Infinity}], team = [{car,seenAge:Infinity}];
  const start = run[0].time;
  let previous = start, blocked = 0, lastSeen, checked = 0;
  const samples = new Map([[3.23,false],[211.23,false],[387.73,true],[387.98,true],[388.23,false],[414.98,false]]);
  for (const frame of run) {
    if (!frame.heat) break;
    const unit = frame.units[0];
    const elapsed = +(frame.time-start).toFixed(2);
    const dt = frame.time-previous || 1/60;
    previous = frame.time;
    car.pos.set(unit.x,unit.z);
    car.angle = unit.heading;
    car.roadY = unit.y;
    player.pos.set(frame.player[0],frame.player[1]);
    player.roadY = frame.playerY;
    car.onPlaceRoad = player.onPlaceRoad = true;
    team[0].seenAge = pilot[0].seenAge;
    const visible = control.perceive(dt,team,player,frame.heat,frame.onFoot,frame.hidden);
    const seen = police.sense.perceive(dt,pilot,player,frame.heat,frame.onFoot,frame.hidden,true);
    if (visible && !seen) blocked++;
    if (seen) lastSeen = elapsed;
    if (!samples.has(elapsed)) continue;
    const overTerrain = terrain.sense.perceive(dt,[{car,seenAge:Infinity}],player,frame.heat,false,false,true);
    assert.equal(overTerrain,samples.get(elapsed),'Unexpected solo sight at '+elapsed);
    if (elapsed === 3.23 || elapsed === 211.23) assert(visible,'Expected an otherwise clear line of sight');
    if (elapsed === 414.98) {
      assert(police.trailCold());
      assert(!police.hasContact());
      assert(police.sense.anchor.distanceTo(player.pos)>100);
    }
    checked++;
  }
  assert.equal(checked,samples.size);
  assert(lastSeen >= 387.73 && lastSeen <= 387.98);
  console.log(JSON.stringify({checked,blocked,lastSeen}));
};
