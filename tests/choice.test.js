// A ride needs a moment before it starts. What happens in that moment decides whether it still may.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Choice } from '../src/replay/choice.js';

function list() {
  const seen = { open: true, started: [], asked: [] },
    choice = new Choice(
      () => seen.open,
      ride => seen.started.push(ride),
    );
  const click = what => {
    let ready, fail;
    const ride = new Promise((yes, no) => ([ready, fail] = [() => yes(what), () => no(Error(what))]));
    const done = choice.pick(what, () => (seen.asked.push(what), ride));
    return { done, ready, fail };
  };
  return { seen, choice, click };
}

test('a ride starts when it is ready, and the next click works', async () => {
  const { seen, click } = list();
  for (const name of ['a', 'a', 'b']) {
    const c = click(name);
    c.ready();
    await c.done;
  }
  assert.deepEqual(seen.started, ['a', 'a', 'b']);
});

test('back, or anything else that leaves the list, while it gets ready: nothing starts', async () => {
  for (const button of [true, false]) {
    const { seen, choice, click } = list(),
      c = click('a');
    seen.open = false;
    if (button) choice.drop();
    c.ready();
    await c.done;
    assert.deepEqual(seen.started, []);
    assert.equal(choice.waiting, null);
  }
});

test('back, the list again, another film: only that one starts, whichever is ready first', async () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const { seen, choice, click } = list(),
      a = click('a');
    seen.open = false;
    choice.drop();
    seen.open = true;
    const both = [a, click('b')];
    for (const k of order) {
      both[k].ready();
      await both[k].done;
    }
    assert.deepEqual(seen.started, ['b']);
  }
});

test('back and the list again: the film from before does not start by itself, and can be chosen again', async () => {
  const { seen, choice, click } = list(),
    a = click('a');
  choice.drop();
  const again = click('a');
  a.ready();
  await a.done;
  assert.deepEqual(seen.started, []);
  again.ready();
  await again.done;
  assert.deepEqual(seen.started, ['a']);
});

test('two clicks on one film start it once; a click on another film changes the choice', async () => {
  const { seen, click } = list(),
    a = click('a'),
    twice = click('a');
  await twice.done;
  a.ready();
  await a.done;
  assert.deepEqual(seen.started, ['a']);
  assert.deepEqual(seen.asked, ['a']);
  const [b, c] = [click('b'), click('c')];
  c.ready();
  await c.done;
  b.ready();
  await b.done;
  assert.deepEqual(seen.started, ['a', 'c']);
});

test('a ride that cannot be loaded says so and frees the list; one he turned away from keeps quiet', async () => {
  const { seen, choice, click } = list(),
    a = click('a');
  a.fail();
  await assert.rejects(a.done);
  assert.equal(choice.waiting, null);
  const b = click('b');
  choice.drop();
  b.fail();
  await b.done;
  assert.deepEqual(seen.started, []);
});
