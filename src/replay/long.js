// Saving, opening and laying out hours of riding beside the game: in the page three hours held the picture for up to half a second.
// A worker comes for each job and goes again, so two jobs never wait for each other and none of its memory stays. Whatever goes wrong there, the page does the same work itself, as it always did.
import { jobs } from './long-work.js';

const LATE = 20000, // ms: by then something is wrong with the worker
  SHORT = 2 * 60, // seconds: as quick in the page as a worker takes to come
  SMALL = 150e3; // bytes, some two minutes
export const crew = { make: () => new Worker(new URL('./long-worker.js', import.meta.url), { type: 'module' }) };

const small = given => (given.pages ? given.frames < SHORT * 60 : given.byteLength < SMALL);
function there(job, args) {
  return new Promise((resolve, reject) => {
    const worker = crew.make(),
      end = (how, what) => {
        clearTimeout(late);
        worker.terminate();
        how(what);
      },
      late = setTimeout(() => end(reject, Error('The worker does not answer.')), LATE);
    worker.onmessage = ({ data }) => (data.error ? end(reject, Error(data.error)) : end(resolve, data.done));
    worker.onerror = worker.onmessageerror = e => {
      e.preventDefault?.();
      end(reject, Error(e.message || 'The worker did not start.'));
    };
    try {
      worker.postMessage([job, args]); // copied here and now: what is ridden from now on does not reach it
    } catch (error) {
      end(reject, error);
    }
  });
}
/** One of the jobs in long-work.js. Its first argument is Recorder.state() or the bytes of a file, and stays as it is. */
export async function long(job, ...args) {
  if (!small(args[0]))
    try {
      const done = await there(job, args);
      if (done.tracks && job === 'read') done.tracks = Object.assign(Object.create(null), done.tracks); // as decodeRide makes it
      return done;
    } catch (error) {
      console.warn('long ride, now in the page:', error.message); // a damaged file ends here too: the page finds the same fault and says it in the same words
    }
  return jobs[job](...args);
}
