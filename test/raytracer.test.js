var assert = require('assert');
var P = require('../src/raytracer.js');

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    failed++;
    console.log('FAIL ' + name);
    console.log('     ' + err.message);
  }
}

function close(a, b, tol) {
  assert.ok(Math.abs(a - b) <= (tol === undefined ? 1e-6 : tol), a + ' != ' + b);
}

function render(scene, opts) {
  var o = opts || {};
  var img = P.createImage(o.width || 32, o.height || 18);
  var cam = o.camera || P.camera({ from: P.v(0, 1.5, 4), at: P.v(0, 0.7, 0), fov: 50, aspect: (o.width || 32) / (o.height || 18) });
  for (var pass = 0; pass < (o.passes || 2); pass++) {
    for (var band = 0; band < (o.bands || 1); band++) {
      P.renderBand(img, scene, cam, band, { bands: o.bands || 1, pass: pass, seed: o.seed || 7, maxDepth: o.maxDepth || 6 });
    }
  }
  return img;
}

function variance(values) {
  var mean = 0, i;
  for (i = 0; i < values.length; i++) mean += values[i];
  mean /= values.length;
  var total = 0;
  for (i = 0; i < values.length; i++) total += (values[i] - mean) * (values[i] - mean);
  return total / values.length;
}

test('normalize gives unit length', function () {
  close(P.length(P.normalize(P.v(3, 4, 12))), 1, 1e-12);
});
test('normalize of zero stays zero', function () {
  close(P.length(P.normalize(P.v(0, 0, 0))), 0);
});
test('dot product is symmetric', function () {
  var a = P.v(1, 2, 3), b = P.v(4, 5, 6);
  close(P.dot(a, b), P.dot(b, a));
});
test('cross product is perpendicular to both inputs', function () {
  var a = P.v(1, 0, 0), b = P.v(0, 1, 0);
  var c = P.cross(a, b);
  close(P.dot(c, a), 0);
  close(P.dot(c, b), 0);
});
test('reflection keeps the angle to the normal', function () {
  var d = P.normalize(P.v(1, -1, 0));
  var n = P.v(0, 1, 0);
  var r = P.reflect(d, n);
  close(P.dot(d, n), -P.dot(r, n));
});

test('a ray straight at a sphere hits its near side', function () {
  var scene = { objects: [P.sphere(P.v(0, 0, -5), 1, P.material({}))] };
  var hit = P.intersect({ origin: P.v(0, 0, 0), direction: P.v(0, 0, -1) }, scene);
  close(hit.t, 4, 1e-9);
});
test('a ray past a sphere misses', function () {
  var scene = { objects: [P.sphere(P.v(0, 0, -5), 1, P.material({}))] };
  assert.strictEqual(P.intersect({ origin: P.v(0, 2, 0), direction: P.v(0, 0, -1) }, scene), null);
});
test('a ray from inside a sphere still hits it', function () {
  var scene = { objects: [P.sphere(P.v(0, 0, 0), 1, P.material({}))] };
  var hit = P.intersect({ origin: P.v(0, 0, 0), direction: P.v(0, 0, 1) }, scene);
  close(hit.t, 1, 1e-9);
});
test('hit normals are unit length', function () {
  var scene = { objects: [P.sphere(P.v(0, 0, -5), 1, P.material({}))] };
  var hit = P.intersect({ origin: P.v(0, 0, 0), direction: P.v(0, 0, -1) }, scene);
  close(P.length(hit.normal), 1, 1e-9);
});
test('a floor plane is hit at the right distance', function () {
  var scene = { objects: [P.plane(0, P.material({}))] };
  var hit = P.intersect({ origin: P.v(0, 2, 0), direction: P.v(0, -1, 0) }, scene);
  close(hit.t, 2, 1e-9);
});
test('the nearest object wins', function () {
  var scene = {
    objects: [
      P.sphere(P.v(0, 0, -9), 1, P.material({})),
      P.sphere(P.v(0, 0, -4), 1, P.material({}))
    ]
  };
  var hit = P.intersect({ origin: P.v(0, 0, 0), direction: P.v(0, 0, -1) }, scene);
  close(hit.t, 3, 1e-9);
});

test('the centre ray points where the camera looks', function () {
  var cam = P.camera({ from: P.v(0, 1, 3), at: P.v(0, 1, 0), fov: 60, aspect: 1.5 });
  var centre = P.normalize(P.sub(P.add(cam.lowerLeft, P.add(P.mul(cam.horizontal, 0.5), P.mul(cam.vertical, 0.5))), cam.origin));
  close(centre.x, 0, 1e-9);
  close(centre.y, 0, 1e-9);
  close(centre.z, -1, 1e-9);
});

test('a studio render is not black', function () {
  var img = render(P.scenes.studio());
  assert.ok(P.meanLuminance(img) > 0.005, 'mean luminance ' + P.meanLuminance(img));
});
test('a studio render is not blown out', function () {
  var img = render(P.scenes.studio());
  assert.ok(P.meanLuminance(img) < 2, 'mean luminance ' + P.meanLuminance(img));
});
test('the image has real variation between pixels', function () {
  var img = render(P.scenes.studio());
  var lums = [];
  for (var p = 0; p < 32 * 18; p++) lums.push(img.data[p * 3] + img.data[p * 3 + 1] + img.data[p * 3 + 2]);
  assert.ok(variance(lums) > 0, 'pixels are identical, the scene did not render');
});
test('no pixel holds a NaN or a negative value', function () {
  var img = render(P.scenes.glass());
  for (var i = 0; i < img.data.length; i++) {
    assert.ok(isFinite(img.data[i]), 'non-finite value at ' + i);
    assert.ok(img.data[i] >= 0, 'negative value at ' + i);
  }
});
test('every pixel gets the sample count it was asked for', function () {
  var img = render(P.scenes.dome(), { width: 8, height: 6, passes: 3, maxDepth: 3 });
  for (var p = 0; p < 48; p++) assert.strictEqual(img.samples[p], 3);
});
test('the same seed renders the same image', function () {
  var a = render(P.scenes.studio(), { width: 12, height: 8, seed: 42, passes: 1 });
  var b = render(P.scenes.studio(), { width: 12, height: 8, seed: 42, passes: 1 });
  for (var i = 0; i < a.data.length; i++) assert.strictEqual(a.data[i], b.data[i]);
});
test('a different seed renders different noise', function () {
  var a = render(P.scenes.studio(), { width: 12, height: 8, seed: 1, passes: 1 });
  var b = render(P.scenes.studio(), { width: 12, height: 8, seed: 2, passes: 1 });
  var differs = false;
  for (var i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) differs = true;
  assert.ok(differs, 'seeds produced identical images');
});
test('more passes converge towards the same average brightness', function () {
  var one = render(P.scenes.studio(), { width: 16, height: 10, passes: 1 });
  var many = render(P.scenes.studio(), { width: 16, height: 10, passes: 12 });
  var a = P.meanLuminance(one);
  var b = P.meanLuminance(many);
  assert.ok(Math.abs(a - b) / Math.max(b, 1e-6) < 0.6, 'means drifted apart: ' + a + ' vs ' + b);
});
test('a brighter light gives a brighter image', function () {
  var dim = {
    sky: { top: P.v(0, 0, 0), bottom: P.v(0, 0, 0) },
    objects: [
      P.sphere(P.v(0, 0, 0), 0.5, P.material({ kind: 'diffuse', color: P.v(0.8, 0.8, 0.8) })),
      P.sphere(P.v(0, 3, 0), 1, P.material({ kind: 'light', color: P.v(1, 1, 1), emission: 2 }))
    ]
  };
  var bright = JSON.parse(JSON.stringify(dim));
  bright.objects[1].material.emission = 12;
  var a = P.meanLuminance(render(dim, { width: 16, height: 16, maxDepth: 3 }));
  var b = P.meanLuminance(render(bright, { width: 16, height: 16, maxDepth: 3 }));
  assert.ok(b > a, 'bright ' + b + ' was not brighter than dim ' + a);
});
test('an empty black scene renders black', function () {
  var img = render({ sky: { top: P.v(0, 0, 0), bottom: P.v(0, 0, 0) }, objects: [] }, { width: 8, height: 8, passes: 1 });
  close(P.meanLuminance(img), 0, 1e-12);
});
test('a band renders only its own rows', function () {
  var scene = P.scenes.studio();
  var img = P.createImage(6, 8);
  var cam = P.camera({ from: P.v(0, 1.5, 4), at: P.v(0, 0.7, 0), fov: 50, aspect: 6 / 8 });
  P.renderBand(img, scene, cam, 0, { bands: 2, pass: 0, seed: 3, maxDepth: 3 });
  assert.strictEqual(img.samples[0], 1);
  assert.strictEqual(img.samples[6], 0);
});

test('toRGBA fills four channels per pixel', function () {
  var img = render(P.scenes.studio(), { width: 8, height: 4, passes: 1 });
  var rgba = P.toRGBA(img);
  assert.strictEqual(rgba.length, 8 * 4 * 4);
  for (var i = 3; i < rgba.length; i += 4) assert.strictEqual(rgba[i], 255);
});
test('toRGBA output stays inside 0-255', function () {
  var img = render(P.scenes.glass(), { width: 8, height: 4, passes: 1 });
  var rgba = P.toRGBA(img, { exposure: 8 });
  for (var i = 0; i < rgba.length; i++) {
    assert.ok(rgba[i] >= 0 && rgba[i] <= 255, 'out of range: ' + rgba[i]);
  }
});
test('exposure brightens the output', function () {
  var img = render(P.scenes.studio(), { width: 8, height: 4, passes: 2 });
  var normal = P.toRGBA(img);
  var hot = P.toRGBA(img, { exposure: 3 });
  var normalSum = 0, hotSum = 0;
  for (var i = 0; i < normal.length; i += 4) {
    normalSum += normal[i];
    hotSum += hot[i];
  }
  assert.ok(hotSum > normalSum);
});
test('every scene in the library renders something', function () {
  Object.keys(P.scenes).forEach(function (name) {
    var img = render(P.scenes[name](), { width: 10, height: 6, passes: 1, maxDepth: 4 });
    assert.ok(P.meanLuminance(img) > 0, name + ' rendered a black frame');
  });
});

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exit(1);
