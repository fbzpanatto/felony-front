import type { VehicleSpec, VehicleType } from './types';

export const SIDEWALK_H = 0.2;
export const BUS_WHEELBASE_RATIO = 0.5170706666666667;
export const KANJO_WHEELBASE_RATIO = 0.585;

export const VEHICLE_SPECS: Readonly<Record<VehicleType, VehicleSpec>> = {
  sedan:       { maxSpeed: 38, accel: 5.19,  mass: 1.071, hp: 110, len: 4.95, wid: 2.20, hgt: 1.48, cls: 'car', drivetrain: 'fwd', brake: 6.33, grip: 9.4, steerRate: 4.8, steerMax: 0.57, driftGrip: 2.3, offroadMult: 1.3, maxLateralG: 0.96 },
  hatch:       { maxSpeed: 35, accel: 8.5,  mass: 1.35, hp: 95,  len: 4.50, wid: 2.04, hgt: 1.54, cls: 'car', drivetrain: 'fwd', brake: 10.0, grip: 9.0, steerRate: 4.0, steerMax: 0.54, driftGrip: 2.6, offroadMult: 1.3, maxLateralG: 1.00 },
  muscle:      { maxSpeed: 52, accel: 7.43, mass: 1.746, hp: 140, len: 5.35, wid: 2.32, hgt: 1.46, cls: 'car', drivetrain: 'rwd', brake: 6.02, grip: 11.3, steerRate: 4.8, steerMax: 0.55, driftGrip: 2.1, offroadMult: 1.2, maxLateralG: 1.25, powerOversteer: 0.26 },
  kaido:       { maxSpeed: 46, accel: 7.14, mass: 1.56, hp: 125, len: 4.90, wid: 2.18, hgt: 1.44, cls: 'car', drivetrain: 'awd', brake: 8.29, grip: 11.5, steerRate: 4.6, steerMax: 0.56, driftGrip: 2.6, offroadMult: 1.4, maxLateralG: 1.40 },
  kanjo:       { maxSpeed: 49, accel: 6.01, mass: 1.507, hp: 130, len: 4.60, wid: 2.10, hgt: 1.40, cls: 'car', drivetrain: 'rwd', brake: 8.35, grip: 10.9, steerRate: 4.9, steerMax: 0.57, driftGrip: 1.9, offroadMult: 1.2, maxLateralG: 1.24, powerOversteer: 0.18 },
  apex:        { maxSpeed: 48, accel: 6.67, mass: 1.288, hp: 125, len: 4.58, wid: 2.06, hgt: 1.32, cls: 'car', drivetrain: 'rwd', brake: 8.71, grip: 10.5, steerRate: 5.6, steerMax: 0.60, driftGrip: 1.8, offroadMult: 1.2, maxLateralG: 1.25, powerOversteer: 0.18 },
  powerrage:   { maxSpeed: 51.46, accel: 7.17, mass: 1.28, hp: 125, len: 4.58, wid: 2.16, hgt: 1.53, cls: 'car', drivetrain: 'rwd', brake: 9.54, grip: 10.5, steerRate: 5.2, steerMax: 0.60, driftGrip: 1.9, offroadMult: 1.2, maxLateralG: 1.02, powerOversteer: 0.22 },
  ttrs:        { maxSpeed: 51, accel: 8.2, mass: 1.45, hp: 125, len: 4.5, wid: 2.09, hgt: 1.44, cls: 'car', drivetrain: 'awd', brake: 9.7, grip: 11.5, steerRate: 4.8, steerMax: 0.57, driftGrip: 3.0, offroadMult: 1.2, maxLateralG: 1.0 },
  ttrscup:     { maxSpeed: 58, accel: 9.25, mass: 1.32, hp: 155, len: 4.68, wid: 2.22, hgt: 1.44, cls: 'car', drivetrain: 'awd', brake: 11.4, grip: 12.8, steerRate: 5.1, steerMax: 0.57, driftGrip: 2.7, offroadMult: 0.95, maxLateralG: 1.18 },
  bavarian:    { maxSpeed: 52, accel: 7.28, mass: 1.35, hp: 135, len: 4.80, wid: 2.14, hgt: 1.45, cls: 'car', drivetrain: 'rwd', brake: 10.22, grip: 11.2, steerRate: 5.2, steerMax: 0.58, driftGrip: 2.3, offroadMult: 1.1, maxLateralG: 1.35, powerOversteer: 0.14 },
  fuoco:       { maxSpeed: 58, accel: 8.07, mass: 1.369, hp: 90,  len: 4.70, wid: 2.36, hgt: 1.31, cls: 'car', drivetrain: 'rwd', brake: 5.86, grip: 9.0, steerRate: 4.6, steerMax: 0.54, driftGrip: 1.7, offroadMult: 1.8, maxLateralG: 1.00, powerOversteer: 0.22 },
  ronin:       { maxSpeed: 48, accel: 7.6, mass: 1.579, hp: 120, len: 4.80, wid: 2.14, hgt: 1.38, cls: 'car', drivetrain: 'rwd', brake: 8.25, grip: 10.8, steerRate: 5.0, steerMax: 0.58, driftGrip: 2.0, offroadMult: 1.3, maxLateralG: 1.18, powerOversteer: 0.15 },
  shogun:      { maxSpeed: 45, accel: 7.34, mass: 1.27, hp: 120, len: 4.70, wid: 2.10, hgt: 1.52, cls: 'car', drivetrain: 'awd', brake: 7.85, grip: 13.0, steerRate: 5.6, steerMax: 0.57, driftGrip: 2.8, offroadMult: 0.8, maxLateralG: 1.10 },
  charger69:   { maxSpeed: 45, accel: 5.68, mass: 1.687, hp: 180, len: 5.00, wid: 2.40, hgt: 1.47, cls: 'car', drivetrain: 'rwd', brake: 6.97, grip: 8.7, steerRate: 3.7, steerMax: 0.51, driftGrip: 1.6, offroadMult: 1.5, maxLateralG: 0.98, powerOversteer: 0.22 },
  tofu86:      { maxSpeed: 43, accel: 5.65, mass: 0.94, hp: 85, len: 4.48, wid: 2.02, hgt: 1.40, cls: 'car', drivetrain: 'rwd', brake: 7.9, grip: 8.0, steerRate: 5.0, steerMax: 0.60, driftGrip: 1.5, offroadMult: 1.0, maxLateralG: 0.95, powerOversteer: 0.14 },
  esprit:      { maxSpeed: 52, accel: 5.83, mass: 1.24, hp: 100, len: 4.60, wid: 2.08, hgt: 1.35, cls: 'car', drivetrain: 'rwd', brake: 8.09, grip: 11.0, steerRate: 5.2, steerMax: 0.58, driftGrip: 1.6, offroadMult: 1.5, maxLateralG: 1.10, powerOversteer: 0.20 },
  countach:    { maxSpeed: 52, accel: 7.58, mass: 1.597, hp: 100, len: 4.70, wid: 2.35, hgt: 1.22, cls: 'car', drivetrain: 'rwd', brake: 6.54, grip: 9.5, steerRate: 3.5, steerMax: 0.48, driftGrip: 2.0, offroadMult: 1.4, maxLateralG: 0.95, powerOversteer: 0.13 },
  dmc:         { maxSpeed: 41, accel: 3.93, mass: 1.29, hp: 140, len: 4.50, wid: 2.04, hgt: 1.23, cls: 'car', drivetrain: 'rwd', brake: 6.34, grip: 8.0, steerRate: 3.5, steerMax: 0.50, driftGrip: 2.0, offroadMult: 1.2, maxLateralG: 0.88, powerOversteer: 0.06 },
  taxi:        { maxSpeed: 36, accel: 8.0,  mass: 1.65, hp: 115, len: 4.95, wid: 2.20, hgt: 1.48, cls: 'car', drivetrain: 'fwd', brake: 10.0, grip: 8.5, steerRate: 4.4, steerMax: 0.55, driftGrip: 2.1, offroadMult: 1.3, maxLateralG: 0.94 },
  pickup:      { maxSpeed: 34, accel: 7.22,  mass: 2.30, hp: 160, len: 5.35, wid: 2.38, hgt: 1.74, cls: 'car', drivetrain: 'rwd', brake: 9.0,  grip: 7.5, steerRate: 3.9, steerMax: 0.50, driftGrip: 2.4, offroadMult: 0.9, maxLateralG: 0.82, powerOversteer: 0.18 },
  van:         { maxSpeed: 30, accel: 6.5,  mass: 2.50, hp: 185, len: 5.20, wid: 2.28, hgt: 2.18, cls: 'van', drivetrain: 'rwd', brake: 8.5,  grip: 8.0, steerRate: 3.5, steerMax: 0.48, driftGrip: 4.5, offroadMult: 1.2, maxLateralG: 0.74 },
  truck:       { maxSpeed: 25, accel: 4.5,  mass: 8.50, hp: 340, len: 10.20, wid: 2.90, hgt: 3.60, cls: 'heavy', drivetrain: 'rwd', brake: 7.2, grip: 6.0, steerRate: 2.5, steerMax: 0.45, driftGrip: 1.5, offroadMult: 0.8, maxLateralG: 0.58 },
  semi:        { maxSpeed: 24, accel: 4.0,  mass: 9.00, hp: 380, len: 6.90,  wid: 2.90, hgt: 3.60, cls: 'heavy', drivetrain: 'rwd', brake: 7.0, grip: 6.0, steerRate: 2.5, steerMax: 0.50, driftGrip: 1.5, offroadMult: 0.9, maxLateralG: 0.55 },
  bus:         { maxSpeed: 22, accel: 3.8,  mass: 13.00,hp: 420, len: 12.00,wid: 2.95, hgt: 3.20, cls: 'heavy', drivetrain: 'rwd', brake: 6.5, grip: 5.6, steerRate: 2.35, steerMax: 0.46, driftGrip: 1.5, offroadMult: 1.0, maxLateralG: 0.50 },
  moto:        { maxSpeed: 50, accel: 9.7, mass: 0.202, hp: 55,  len: 2.20, wid: 0.90, hgt: 1.20, cls: 'bike', drivetrain: 'rwd', brake: 7.96, grip: 9.5, steerRate: 5.4, steerMax: 0.62, driftGrip: 2.6, offroadMult: 0.7, maxLateralG: 1.40, powerOversteer: 0.10 },
  superbike:   { maxSpeed: 58.4, accel: 10.8, mass: 0.198, hp: 48, len: 2.16, wid: 0.87, hgt: 1.22, cls: 'bike', drivetrain: 'rwd', brake: 8.9, grip: 10.8, steerRate: 5.6, steerMax: 0.56, driftGrip: 2.6, offroadMult: 1.2, maxLateralG: 1.10, powerOversteer: 0.12 },
  interceptor: { maxSpeed: 54, accel: 6.25, mass: 1.479, hp: 140, len: 4.72, wid: 2.32, hgt: 1.41, cls: 'car', drivetrain: 'rwd', brake: 8.58, grip: 11.0, steerRate: 7.75, steerMax: 0.60, driftGrip: 2.8, offroadMult: 1.3, maxLateralG: 1.18 },
  'interceptor-c5': { maxSpeed: 54, accel: 6.25, mass: 1.479, hp: 140, len: 4.72, wid: 2.32, hgt: 1.41, cls: 'car', drivetrain: 'rwd', brake: 8.58, grip: 11.0, steerRate: 7.75, steerMax: 0.60, driftGrip: 2.8, offroadMult: 1.3, maxLateralG: 1.18 },
  swat:        { maxSpeed: 36, accel: 8.5, mass: 8.00, hp: 360, len: 4.72, wid: 2.32, hgt: 1.41, cls: 'van', drivetrain: 'awd', brake: 9.5, grip: 8.5, steerRate: 3.7, steerMax: 0.50, driftGrip: 1.8, offroadMult: 1.0, maxLateralG: 0.70 },
  kansainx:    { maxSpeed: 51, accel: 5.3, mass: 1.161, hp: 110, len: 4.70, wid: 2.10, hgt: 1.47, cls: 'car', drivetrain: 'fwd', brake: 8.57, grip: 11.5, steerRate: 5.4, steerMax: 0.58, driftGrip: 2.0, offroadMult: 1.4, maxLateralG: 1.18 },
  delta:       { maxSpeed: 46, accel: 6.20, mass: 1.34, hp: 120, len: 4.25, wid: 2.05, hgt: 1.52, cls: 'car', drivetrain: 'awd', brake: 8.15, grip: 12.8, steerRate: 5.3, steerMax: 0.59, driftGrip: 2.3, offroadMult: 0.72, maxLateralG: 0.89 },
  chevette:    { maxSpeed: 38, accel: 3.45, mass: 0.92, hp: 80, len: 4.60, wid: 2.15, hgt: 1.50, cls: 'car', drivetrain: 'rwd', brake: 6.65, grip: 8.2, steerRate: 4.6, steerMax: 0.57, driftGrip: 1.8, offroadMult: 1.2, maxLateralG: 0.74, powerOversteer: 0.10 },
  gol:         { maxSpeed: 39, accel: 4.12, mass: 0.96, hp: 105, len: 4.08, wid: 1.96, hgt: 1.43, cls: 'car', drivetrain: 'fwd', brake: 7.35, grip: 8.7, steerRate: 4.6, steerMax: 0.55, driftGrip: 1.9, offroadMult: 1.2, maxLateralG: 0.79 },
  escort:      { maxSpeed: 47, accel: 6.29, mass: 1.373, hp: 125, len: 4.70, wid: 2.08, hgt: 1.47, cls: 'car', drivetrain: 'awd', brake: 8.33, grip: 12.5, steerRate: 5.2, steerMax: 0.58, driftGrip: 2.6, offroadMult: 0.75, maxLateralG: 1.20 },
  deora:       { maxSpeed: 62, accel: 9.5, mass: 1.55, hp: 130, len: 5.00, wid: 2.08, hgt: 1.57, cls: 'car', drivetrain: 'rwd', brake: 10.4, grip: 11.8, steerRate: 5.3, steerMax: 0.58, driftGrip: 2.1, offroadMult: 1.3, maxLateralG: 1.05, powerOversteer: 0.22 },
  mach6:       { maxSpeed: 64, accel: 10.2, mass: 0.98, hp: 110, len: 5.00, wid: 2.21, hgt: 1.26, cls: 'car', drivetrain: 'awd', brake: 10.8, grip: 13.0, steerRate: 6.0, steerMax: 0.60, driftGrip: 2.2, offroadMult: 1.6, maxLateralG: 1.15, powerOversteer: 0.20 },
};

export const STREET_CONFIG = {
  CHUNK: 80,
  ROAD_W: 27.6,
  LANE: 6.9,
  LANE_INNER: 3.45,
  LANE_OUTER: 10.35,
  SIDEWALK_H,
  WHEELBASE_RATIO: 0.58,
  VEHICLES: VEHICLE_SPECS,
  SPEED_LIMIT: 17,
  SIDEWALK_WIDTH: 2.8,
};
