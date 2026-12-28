// A second core for folds.js: works out one map and is done.
import * as numbers from './folds.js';

onmessage = ({ data }) => {
  const all = numbers[data]();
  postMessage(all, [all.buffer]);
};
