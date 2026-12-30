import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REVISION } from 'three/webgpu';
import { ended } from '../src/gone.js';

const END = '\n\toutput.color = c;\n\n\treturn output;',
  over = (flow, codes) => ended(flow + END, codes).includes('discard; return output;');

test('a point thrown away ends its program', () => assert.ok(over('if ( a < 0.5 ) { discard; }\n c = textureSampleLevel( bark, s, uv, 0.0 );')));
test('not where its neighbours still ask how far a number moves', () => {
  for (const asks of ['textureSample( m, s, uv )', 'textureSampleBias( m, s, uv, -0.8 )', 'dpdx( uv )', 'dpdyFine( uv )', 'fwidth( uv.x )']) {
    assert.ok(!over(`if ( a < 0.5 ) { discard; }\n c = ${asks};`), asks);
    assert.ok(over(`a = ${asks}; if ( a < 0.5 ) { discard; }\n c = 1.0;`), asks + ' before it');
    assert.ok(!over(`for ( var i = 0; i < 4; i ++ ) { a = ${asks}; if ( a < 0.5 ) { discard; } }`), asks + ' in the same loop');
    const far = `fn deep( uv: vec2<f32> ) -> f32 { return ${asks}; }\nfn near( uv: vec2<f32> ) -> f32 { return deep( uv ); }\nfn plain( x: f32 ) -> f32 { return x; }`;
    assert.ok(!over('if ( a < 0.5 ) { discard; }\n c = near( uv );', far), asks + ' two functions away');
    assert.ok(over('if ( a < 0.5 ) { discard; }\n c = plain( a );', far), 'another function');
    assert.ok(!over('if ( a < 0.5 ) { discard; }\n c = near( uv );', far.replaceAll('\n', ' ')), 'all functions in one line');
    assert.ok(over('if ( a < 0.5 ) { discard; }\n c = plain( a );', far + ` // fn plain( x ) once asked ${asks}`), 'a remark');
  }
});
test('what does not throw points away, or ends otherwise, stays letter for letter', () => {
  assert.equal(ended('c = a;' + END), 'c = a;' + END);
  const own = 'if ( a < 0.5 ) { discard; }\n return nodeVar3;';
  assert.equal(ended(own), own);
});
test('three.js still writes its programs the way src/gone.js reads them', () => {
  assert.equal(REVISION, '188', 'look at src/gone.js again, then change the number here');
  const builder = readFileSync('node_modules/three/src/renderers/webgpu/nodes/WGSLNodeBuilder.js', 'utf8');
  assert.ok(builder.includes('_getWGSLFragmentCode( shadersData.fragment )') && builder.includes('\\n\\n\\treturn output;`'));
});
