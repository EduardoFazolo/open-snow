// Everything about a whole ride that takes long: hours of riding laid out as tracks, packed into a file, read out of one. Done by long-worker.js, or by the page itself where that cannot be (long.js).
import { encodeRide, decodeRide } from './format.js';
import { Recorder } from './recorder.js';

/** A ride as it goes into the store: its line in the list and its bytes. */
export function filed(ride) {
  if (!ride.tracks.position) throw Error('This ride has no board path.');
  const { name = 'Untitled', date = new Date().toISOString(), duration, run = '', film = !!ride.tracks.headPosition } = ride;
  return { row: { name, date, duration, run, film }, bytes: encodeRide({ ...ride, name, date, run, film }) };
}
export const jobs = {
  /** What the recorder holds (Recorder.state) as a ride, and as a file. */
  laid: (state, meta) => Recorder.from(state).snapshot(meta),
  file: (state, meta) => filed(Recorder.from(state).snapshot(meta)),
  read: bytes => decodeRide(bytes),
  /** A file from outside, for the store. */
  bring(bytes, name) {
    const ride = decodeRide(bytes);
    ride.name ||= name;
    return filed(ride);
  },
  /** A saved ride to give away. */
  give(bytes) {
    const ride = decodeRide(bytes);
    return { name: ride.name, bytes: encodeRide(ride) };
  },
};
