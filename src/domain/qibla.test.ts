import { describe, expect, it } from 'vitest';
import { calculateQibla } from './qibla';

describe('calculateQibla great-circle bearing', () => {
  it('matches independently verified reference bearings', () => {
    // Barak Valley, Assam, India (24.8167, 92.8000) -> 277.4 deg W (verified against spherical trig & AlAdhan)
    const barak = calculateQibla(24.8167, 92.8);
    expect(barak.valid).toBe(true);
    expect(barak.bearingDeg).toBeCloseTo(277.4, 1);
    expect(barak.cardinal).toBe('W');

    // London, UK (51.5074, -0.1278) -> ~119.0 deg ESE
    const london = calculateQibla(51.5074, -0.1278);
    expect(london.valid).toBe(true);
    expect(london.bearingDeg).toBeCloseTo(119.0, 0);

    // New York, USA (40.7128, -74.0060) -> ~58.5 deg ENE
    const nyc = calculateQibla(40.7128, -74.006);
    expect(nyc.valid).toBe(true);
    expect(nyc.bearingDeg).toBeCloseTo(58.5, 0);

    // Tokyo, Japan (35.6762, 139.6503) -> ~293.0 deg WNW
    const tokyo = calculateQibla(35.6762, 139.6503);
    expect(tokyo.valid).toBe(true);
    expect(tokyo.bearingDeg).toBeCloseTo(293.0, 0);

    // Sydney, Australia (-33.8688, 151.2093) -> ~277.5 deg W
    const sydney = calculateQibla(-33.8688, 151.2093);
    expect(sydney.valid).toBe(true);
    expect(sydney.bearingDeg).toBeCloseTo(277.5, 0);
  });

  it('handles Kaaba proximity, poles, antipodal point, and invalid coordinates', () => {
    const atKaaba = calculateQibla(21.4225, 39.8262);
    expect(atKaaba.valid).toBe(true);
    expect(atKaaba.atKaaba).toBe(true);
    expect(atKaaba.bearingDeg).toBeNull();
    expect(atKaaba.distanceKm).toBe(0);

    const northPole = calculateQibla(90, 0);
    expect(northPole.valid).toBe(true);
    expect(northPole.atPole).toBe('north');
    expect(northPole.bearingDeg).toBe(180);

    const southPole = calculateQibla(-90, 0);
    expect(southPole.valid).toBe(true);
    expect(southPole.atPole).toBe('south');
    expect(southPole.bearingDeg).toBe(0);

    const antipode = calculateQibla(-21.4225, -140.1738);
    expect(antipode.valid).toBe(true);
    expect(antipode.isAntipodal).toBe(true);

    expect(calculateQibla(91, 0).valid).toBe(false);
    expect(calculateQibla(0, -181).valid).toBe(false);
    expect(calculateQibla(Number.NaN, 92.8).valid).toBe(false);
    expect(calculateQibla(24, Number.POSITIVE_INFINITY).valid).toBe(false);
  });
});
