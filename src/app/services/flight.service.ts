import { Injectable } from '@angular/core';
import { FlightPhysics } from './flight-physics';

@Injectable({ providedIn: 'root' })
export class FlightService extends FlightPhysics {}
