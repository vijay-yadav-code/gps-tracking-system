import {
  ingestLocationSchema,
  MAX_FUTURE_SKEW_MS,
  MAX_STALE_MS,
} from '../../src/modules/location/location.schema';

describe('ingestLocationSchema', () => {
  const validPayload = () => ({
    driverId: 'DRIVER-001',
    bookingId: 'BOOKING-001',
    latitude: 51.5074,
    longitude: -0.1278,
    accuracy: 8,
    heading: 180,
    speed: 12.5,
    recordedAt: new Date().toISOString(),
  });

  it('accepts a valid location payload', () => {
    const result = ingestLocationSchema.safeParse(validPayload());
    expect(result.success).toBe(true);
  });

  it('accepts nullable or omitted optional accuracy, heading, and speed', () => {
    const withNulls = {
      ...validPayload(),
      accuracy: null,
      heading: null,
      speed: null,
    };
    expect(ingestLocationSchema.safeParse(withNulls).success).toBe(true);

    const { accuracy: _a, heading: _h, speed: _s, ...omitted } = validPayload();
    expect(ingestLocationSchema.safeParse(omitted).success).toBe(true);
  });

  it('accepts ISO datetime with explicit timezone offset', () => {
    const payload = {
      ...validPayload(),
      recordedAt: new Date().toISOString().replace('Z', '+00:00'),
    };
    expect(ingestLocationSchema.safeParse(payload).success).toBe(true);
  });

  it('rejects missing or out-of-range latitude and longitude', () => {
    const { latitude: _lat, ...noLat } = validPayload();
    expect(ingestLocationSchema.safeParse(noLat).success).toBe(false);

    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), latitude: 90.001 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), latitude: -90.001 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), longitude: 180.001 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), longitude: -180.001 }).success
    ).toBe(false);
  });

  it('rejects negative accuracy/speed and out-of-range heading', () => {
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), accuracy: -1 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), speed: -0.5 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), heading: -1 }).success
    ).toBe(false);
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), heading: 360.1 }).success
    ).toBe(false);
  });

  it('rejects missing or invalid recordedAt', () => {
    const { recordedAt: _r, ...noRecordedAt } = validPayload();
    expect(ingestLocationSchema.safeParse(noRecordedAt).success).toBe(false);

    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), recordedAt: 'not-a-date' }).success
    ).toBe(false);

    // Must include timezone offset / Z
    expect(
      ingestLocationSchema.safeParse({
        ...validPayload(),
        recordedAt: '2026-12-22T12:00:00',
      }).success
    ).toBe(false);
  });

  it('rejects recordedAt more than 5 minutes in the future', () => {
    const tooFuture = new Date(Date.now() + MAX_FUTURE_SKEW_MS + 60_000).toISOString();
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), recordedAt: tooFuture }).success
    ).toBe(false);

    const withinFuture = new Date(Date.now() + MAX_FUTURE_SKEW_MS - 30_000).toISOString();
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), recordedAt: withinFuture }).success
    ).toBe(true);
  });

  it('rejects recordedAt older than 24 hours', () => {
    const tooOld = new Date(Date.now() - MAX_STALE_MS - 60_000).toISOString();
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), recordedAt: tooOld }).success
    ).toBe(false);

    const within24h = new Date(Date.now() - MAX_STALE_MS + 60_000).toISOString();
    expect(
      ingestLocationSchema.safeParse({ ...validPayload(), recordedAt: within24h }).success
    ).toBe(true);
  });
});
