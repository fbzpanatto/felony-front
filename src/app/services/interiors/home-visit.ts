import { signal } from '@angular/core';
import type { GraphicsService } from '../graphics.service';
import { Vector3 } from 'three';
import { renderOrigin } from '../graphics/render-origin';
import { nearSerraDoor, serra, doorX, doorZ } from './serra';
import { Room } from './room';

export class HomeVisit {
  readonly inside = signal(false);
  readonly prompt = signal('');
  readonly marker = signal('');
  private readonly screen = new Vector3();
  private room?: Room;
  private loading = false;
  private failed = false;
  private waiting = false;

  reset(): void {
    this.marker.set('');
    this.inside.set(false);
    this.prompt.set('');
    this.waiting = false;
  }

  approach(x: number, y: number, z: number, graphics: GraphicsService): boolean {
    const near = nearSerraDoor(x,y,z);
    if (!near) {
      this.waiting = false;
      this.prompt.set('');
      if ((x-doorX)**2+(z-doorZ)**2 > 26**2) {
        this.marker.set('');
        return false;
      }
      const point = this.screen.set(doorX-renderOrigin.x,982.6,doorZ-renderOrigin.z).project(graphics.activeCamera);
      this.marker.set(Math.abs(point.z) <= 1 && Math.abs(point.x)<.9 && Math.abs(point.y)<.9
        ? 'translate(-50%,-100%) translate('+Math.round((1+point.x)*window.innerWidth/2)+'px,'+Math.round((1-point.y)*window.innerHeight/2)+'px)'
        : '');
      return false;
    }
    this.marker.set('');
    if (!this.room && !this.loading && !this.failed) this.load();
    this.prompt.set(this.failed ? 'Tentar abrir novamente' : this.waiting ? 'Preparando a casa…' : 'Entrar em casa');
    return true;
  }

  private load(): void {
    const room = new Room(serra);
    this.loading = true;
    this.failed = false;
    void room.prepare().then(() => {
      this.room = room;
    }).catch((error: unknown) => {
      console.error('Interior unavailable',error);
      this.failed = true;
      this.waiting = false;
    }).finally(() => { this.loading = false; });
  }

  interact(): void {
    if (this.inside()) {
      if (this.room?.atDoor()) this.reset();
      return;
    }
    if (this.failed) this.load();
    this.waiting = true;
  }

  frame(graphics: GraphicsService, keys: Record<string,boolean>, dt: number, wanted: boolean): boolean {
    if (wanted) this.waiting = false;
    if (!this.room || !(this.inside() || this.waiting)) return false;
    if (!this.inside()) {
      this.waiting = false;
      this.room.enter();
      this.inside.set(true);
      graphics.setMouseLook(false);
    }
    this.room.update(dt,keys);
    this.prompt.set(this.room.atDoor() ? 'Sair de casa' : '');
    graphics.renderInterior(this.room.scene,this.room.camera);
    return true;
  }
}
