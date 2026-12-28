// A second core that unpacks one piece at a time, see packed.js.
import { open } from './codec.js';

postMessage('awake');
onmessage = async ({ data: { packed, rule, bytes, out } }) => {
  try {
    await open(packed, rule, bytes, out);
    postMessage({ good: true, out }, [out]);
  } catch (e) {
    postMessage({ good: false, out, why: String(e) }, [out]); // the message alone can be empty
  }
};
