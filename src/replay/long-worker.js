// One long job of long.js, then this worker goes home.
import { jobs } from './long-work.js';
onmessage = ({ data: [job, args] }) => {
  let done, error;
  try {
    done = jobs[job](...args);
  } catch (e) {
    error = String(e);
  }
  // handed over, not copied: a ride of three hours is 155 MB when it is laid out
  const move = new Set();
  if (done?.bytes) move.add(done.bytes);
  for (const { values, raw } of Object.values(done?.tracks ?? {})) for (const v of [values, raw]) if (ArrayBuffer.isView(v)) move.add(v.buffer);
  postMessage(error ? { error } : { done }, [...move]);
};
