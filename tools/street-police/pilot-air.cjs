const assert = require('node:assert/strict');

module.exports = function pilotAir(api, police) {
  const material = new api.MeshBasicMaterial();
  const graphics = {geo:{box:new api.BoxGeometry()},mat:{dark:material,metal:material,neonRed:material},tex:{glow:new api.Texture()}};
  const {city,scene} = police.deps;
  const ground = {...city, wheelSurface:(x,z) => ({...city.wheelSurface(x,z),absoluteY:true})};
  const air = police.deps.air = new api.StreetHeli(graphics,ground,scene,()=>0);
  let last=-Infinity, count=0, locked=0, exclusive=0, reacquired=0, pending=false;
  return {
    check(ctx,recorder,dt) {
      const sc = police.list[0], radio = police.radio;
      assert.equal(recorder.latest.mode,'solo-air');
      assert(recorder.latest.air);
      if (air.hasLock()) locked+=dt;
      if (air.hasLock() && sc.seenAge>0) exclusive+=dt;
      if (sc.seenAge > 0 && police.sense.airReport) {
        assert(!sc.direct && !sc.radioAim, 'Air report bypassed route planning');
      }
      const packet = radio.last;
      if (packet && packet.time!==last) {
        assert(air.hasLock() && sc.seenAge>0);
        assert(packet.time-last>=0.5-1e-6);
        assert.equal(packet.time,ctx.time);
        assert.equal(packet.x,police.sense.anchor.x);
        assert.equal(packet.z,police.sense.anchor.y);
        assert.equal(packet.y,police.sense.observedY);
        assert.equal(packet.vx,police.sense.observedVelocity.x);
        assert.equal(packet.vz,police.sense.observedVelocity.y);
        assert.equal(packet.vx,ctx.player.vel.x);
        assert.equal(packet.vz,ctx.player.vel.y);
        if (packet.path !== null) assert.equal(packet.edge,police.navigation.paths[packet.path].edgeId);
        last=packet.time;
        count++;
        pending=true;
        return true;
      }
      if (pending && !sc.seenAge) { reacquired++; pending=false; }
      return false;
    },
    summary() { return {locked,exclusive,count,reacquired}; }
  };
};
