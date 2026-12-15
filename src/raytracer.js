/*!
 * Photon — a small CPU path tracer. No dependencies.
 * Renders by accumulating samples: every pass adds noise-free detail.
 * MIT licensed.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Photon = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var EPSILON = 1e-4;

  /* ---------- vec3 ---------- */

  function v(x, y, z) { return { x: x, y: y, z: z }; }
  function add(a, b) { return v(a.x + b.x, a.y + b.y, a.z + b.z); }
  function sub(a, b) { return v(a.x - b.x, a.y - b.y, a.z - b.z); }
  function mul(a, s) { return v(a.x * s, a.y * s, a.z * s); }
  function hadamard(a, b) { return v(a.x * b.x, a.y * b.y, a.z * b.z); }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) {
    return v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }
  function length(a) { return Math.sqrt(dot(a, a)); }
  function normalize(a) {
    var l = length(a);
    return l === 0 ? v(0, 0, 0) : mul(a, 1 / l);
  }
  function negate(a) { return v(-a.x, -a.y, -a.z); }

  function reflect(d, n) { return sub(d, mul(n, 2 * dot(d, n))); }

  function refract(d, n, eta) {
    var cosi = -dot(d, n);
    var k = 1 - eta * eta * (1 - cosi * cosi);
    if (k < 0) return null;
    var t = add(mul(d, eta), mul(n, eta * cosi - Math.sqrt(k)));
    return normalize(t);
  }

  function schlick(cosine, ior) {
    var r0 = (1 - ior) / (1 + ior);
    r0 = r0 * r0;
    var m = 1 - cosine;
    return r0 + (1 - r0) * m * m * m * m * m;
  }

  /* ---------- random ---------- */

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function onb(n) {
    var up = Math.abs(n.y) < 0.999 ? v(0, 1, 0) : v(1, 0, 0);
    var t = normalize(cross(up, n));
    var b = cross(n, t);
    return { t: t, b: b };
  }

  function sampleHemisphere(n, rng) {
    var r1 = rng();
    var r2 = rng();
    var phi = 2 * Math.PI * r1;
    var r = Math.sqrt(r2);
    var x = r * Math.cos(phi);
    var y = r * Math.sin(phi);
    var z = Math.sqrt(Math.max(0, 1 - r2));
    var basis = onb(n);
    return normalize(add(add(mul(basis.t, x), mul(basis.b, y)), mul(n, z)));
  }

  /* ---------- scene ---------- */

  function sphere(center, radius, material) {
    return { type: 'sphere', center: center, radius: radius, material: material };
  }

  function plane(y, material) {
    return { type: 'plane', y: y, material: material };
  }

  function material(props) {
    return {
      kind: props.kind || 'diffuse',
      color: props.color || v(0.8, 0.8, 0.8),
      emission: props.emission || 0,
      roughness: props.roughness === undefined ? 0 : props.roughness,
      ior: props.ior || 1.5
    };
  }

  function intersect(ray, scene) {
    var closest = Infinity;
    var hit = null;

    for (var i = 0; i < scene.objects.length; i++) {
      var obj = scene.objects[i];
      var t = obj.type === 'sphere' ? hitSphere(ray, obj) : hitPlane(ray, obj);
      if (t !== null && t < closest) {
        closest = t;
        hit = { t: t, object: obj };
      }
    }

    if (!hit) return null;

    var point = add(ray.origin, mul(ray.direction, hit.t));
    var normal;
    if (hit.object.type === 'sphere') {
      normal = normalize(sub(point, hit.object.center));
    } else {
      normal = ray.direction.y < 0 ? v(0, 1, 0) : v(0, -1, 0);
    }
    return { t: hit.t, point: point, normal: normal, material: hit.object.material };
  }

  function hitSphere(ray, s) {
    var oc = sub(ray.origin, s.center);
    var b = dot(oc, ray.direction);
    var c = dot(oc, oc) - s.radius * s.radius;
    var disc = b * b - c;
    if (disc < 0) return null;
    var sq = Math.sqrt(disc);
    var t1 = -b - sq;
    if (t1 > EPSILON) return t1;
    var t2 = -b + sq;
    if (t2 > EPSILON) return t2;
    return null;
  }

  function hitPlane(ray, p) {
    if (Math.abs(ray.direction.y) < 1e-8) return null;
    var t = (p.y - ray.origin.y) / ray.direction.y;
    return t > EPSILON ? t : null;
  }

  function sky(scene, direction) {
    var s = scene.sky || { top: v(0.05, 0.07, 0.12), bottom: v(0.02, 0.02, 0.03) };
    var t = 0.5 * (normalize(direction).y + 1);
    return add(mul(s.bottom, 1 - t), mul(s.top, t));
  }

  function collectLights(scene) {
    if (!scene.lights) {
      scene.lights = scene.objects.filter(function (o) { return o.material && o.material.kind === 'light'; });
    }
    return scene.lights;
  }

  function randomOnSphere(rng) {
    var z = rng() * 2 - 1;
    var r = Math.sqrt(Math.max(0, 1 - z * z));
    var phi = 2 * Math.PI * rng();
    return v(r * Math.cos(phi), r * Math.sin(phi), z);
  }

  // Direct light sampling: one shadow ray per light per bounce. This is what makes
  // the image settle quickly instead of staying grainy for hundreds of passes.
  function directLight(point, normal, scene, rng) {
    var lights = collectLights(scene);
    var total = v(0, 0, 0);
    for (var i = 0; i < lights.length; i++) {
      var light = lights[i];
      var m = light.material;
      var target = add(light.center, mul(randomOnSphere(rng), light.radius));
      var toLight = sub(target, point);
      var dist2 = dot(toLight, toLight);
      if (dist2 < EPSILON) continue;
      var dist = Math.sqrt(dist2);
      var dir = mul(toLight, 1 / dist);
      var cosSurface = dot(normal, dir);
      if (cosSurface <= 0) continue;
      var lightNormal = normalize(sub(target, light.center));
      var cosLight = dot(negate(dir), lightNormal);
      if (cosLight <= 0) continue;
      var shadow = { origin: add(point, mul(normal, EPSILON)), direction: dir };
      var blocked = intersect(shadow, scene);
      if (blocked && blocked.t < dist - EPSILON) continue;
      var area = 4 * Math.PI * light.radius * light.radius;
      var weight = (cosSurface * cosLight * area) / dist2;
      total = add(total, mul(m.color, m.emission * weight));
    }
    return total;
  }

  /* ---------- tracing ---------- */

  function trace(ray, scene, rng, depth, maxDepth, blockLights) {
    if (depth > maxDepth) return v(0, 0, 0);

    var hit = intersect(ray, scene);
    if (!hit) return sky(scene, ray.direction);

    var m = hit.material;

    if (m.kind === 'light') {
      return blockLights ? v(0, 0, 0) : mul(m.color, m.emission);
    }

    var n = hit.normal;
    var d = ray.direction;
    var facing = dot(d, n) < 0 ? n : negate(n);

    if (m.kind === 'metal') {
      var reflected = normalize(add(reflect(d, facing), mul(randomInUnitSphere(rng), m.roughness)));
      if (dot(reflected, facing) <= 0) return v(0, 0, 0);
      var metalRay = { origin: add(hit.point, mul(facing, EPSILON)), direction: reflected };
      return hadamard(m.color, trace(metalRay, scene, rng, depth + 1, maxDepth, false));
    }

    if (m.kind === 'glass') {
      var inside = dot(d, facing) > 0;
      var outward = inside ? negate(facing) : facing;
      var eta = inside ? 1 / m.ior : m.ior;
      var cosi = Math.min(1, Math.abs(dot(d, outward)));
      var fresnel = schlick(cosi, m.ior);
      var originOffset = add(hit.point, mul(outward, EPSILON));

      if (inside || rng() >= fresnel) {
        var refracted = refract(d, outward, eta);
        if (refracted) {
          return hadamard(m.color, trace({ origin: originOffset, direction: refracted }, scene, rng, depth + 1, maxDepth, false));
        }
      }
      var bounced = reflect(d, outward);
      return hadamard(m.color, trace({ origin: originOffset, direction: bounced }, scene, rng, depth + 1, maxDepth, false));
    }

    // diffuse: one shadow ray per light, then one indirect bounce
    var direct = directLight(hit.point, facing, scene, rng);
    var dir = sampleHemisphere(facing, rng);
    var bounceRay = { origin: add(hit.point, mul(facing, EPSILON)), direction: dir };
    // cosine-weighted sampling already carries the cosine, so throughput is the albedo
    var indirect = trace(bounceRay, scene, rng, depth + 1, maxDepth, true);
    return hadamard(m.color, add(direct, indirect));
  }

  function randomInUnitSphere(rng) {
    while (true) {
      var p = v(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
      if (dot(p, p) < 1) return p;
    }
  }

  /* ---------- camera ---------- */

  function camera(options) {
    var o = options || {};
    var lookFrom = o.from || v(0, 1.6, 5);
    var lookAt = o.at || v(0, 1, 0);
    var fov = o.fov || 50;
    var aspect = o.aspect || 16 / 9;

    var theta = (fov * Math.PI) / 180;
    var halfHeight = Math.tan(theta / 2);
    var halfWidth = aspect * halfHeight;
    var origin = lookFrom;
    var forward = normalize(sub(lookAt, origin));
    var right = normalize(cross(forward, v(0, 1, 0)));
    var up = cross(right, forward);

    return {
      origin: origin,
      horizontal: mul(right, 2 * halfWidth),
      vertical: mul(up, 2 * halfHeight),
      lowerLeft: sub(sub(sub(origin, mul(right, halfWidth)), mul(up, halfHeight)), negate(forward))
    };
  }

  function rayForPixel(cam, x, y, width, height, rng) {
    var u = (x + rng()) / width;
    var w = 1 - (y + rng()) / height;
    var point = add(add(cam.lowerLeft, mul(cam.horizontal, u)), mul(cam.vertical, w));
    return { origin: cam.origin, direction: normalize(sub(point, cam.origin)) };
  }

  /* ---------- image ---------- */

  function createImage(width, height) {
    return {
      width: width,
      height: height,
      data: new Float64Array(width * height * 3),
      samples: new Int32Array(width * height)
    };
  }

  function renderBand(image, scene, cam, band, opts) {
    var rng = mulberry32((opts.seed || 1) + band * 7919 + (opts.pass || 0) * 104729);
    var maxDepth = opts.maxDepth || 8;
    var height = image.height;
    var width = image.width;
    for (var y = band; y < height; y += opts.bands || 1) {
      for (var x = 0; x < width; x++) {
        var ray = rayForPixel(cam, x, y, width, height, rng);
        var c = trace(ray, scene, rng, 0, maxDepth);
        var i = (y * width + x) * 3;
        image.data[i] += c.x;
        image.data[i + 1] += c.y;
        image.data[i + 2] += c.z;
        image.samples[y * width + x] += 1;
      }
    }
    return image;
  }

  function toRGBA(image, options) {
    var opts = options || {};
    var exposure = opts.exposure === undefined ? 1 : opts.exposure;
    var out = new Uint8ClampedArray(image.width * image.height * 4);
    for (var p = 0; p < image.width * image.height; p++) {
      var n = image.samples[p] || 1;
      for (var ch = 0; ch < 3; ch++) {
        var value = (image.data[p * 3 + ch] / n) * exposure;
        value = value / (1 + value);              // reinhard tone map
        value = Math.pow(Math.max(0, value), 1 / 2.2); // gamma
        out[p * 4 + ch] = Math.round(Math.min(1, value) * 255);
      }
      out[p * 4 + 3] = 255;
    }
    return out;
  }

  function meanLuminance(image) {
    var total = 0;
    for (var p = 0; p < image.width * image.height; p++) {
      var n = image.samples[p] || 1;
      total += (image.data[p * 3] + image.data[p * 3 + 1] + image.data[p * 3 + 2]) / (3 * n);
    }
    return total / (image.width * image.height);
  }

  /* ---------- scenes ---------- */

  function studioScene() {
    return {
      sky: { top: v(0.30, 0.40, 0.66), bottom: v(0.09, 0.10, 0.14) },
      objects: [
        plane(0, material({ kind: 'diffuse', color: v(0.74, 0.74, 0.78) })),
        sphere(v(-1.15, 0.62, 0.1), 0.62, material({ kind: 'diffuse', color: v(0.75, 0.28, 0.24) })),
        sphere(v(0.2, 0.55, -0.55), 0.55, material({ kind: 'metal', color: v(0.92, 0.92, 0.95), roughness: 0.04 })),
        sphere(v(1.25, 0.5, 0.35), 0.5, material({ kind: 'glass', color: v(0.96, 0.98, 1), ior: 1.5 })),
        sphere(v(-0.1, 0.28, 0.95), 0.28, material({ kind: 'diffuse', color: v(0.85, 0.72, 0.3) })),
        sphere(v(1.1, 4.2, -0.6), 1.1, material({ kind: 'light', color: v(1, 0.97, 0.92), emission: 26 }))
      ]
    };
  }

  function glassScene() {
    return {
      sky: { top: v(0.26, 0.34, 0.55), bottom: v(0.06, 0.07, 0.10) },
      objects: [
        plane(0, material({ kind: 'metal', color: v(0.35, 0.36, 0.42), roughness: 0.12 })),
        sphere(v(0, 0.85, 0), 0.85, material({ kind: 'glass', color: v(1, 1, 1), ior: 1.7 })),
        sphere(v(-1.5, 0.45, 0.5), 0.45, material({ kind: 'diffuse', color: v(0.25, 0.55, 0.9) })),
        sphere(v(1.45, 0.5, -0.3), 0.5, material({ kind: 'metal', color: v(0.95, 0.8, 0.45), roughness: 0.02 })),
        sphere(v(0, 3.8, 0.6), 1.2, material({ kind: 'light', color: v(0.9, 0.95, 1), emission: 22 }))
      ]
    };
  }

  function domeScene() {
    return {
      sky: { top: v(0.22, 0.28, 0.45), bottom: v(0.07, 0.08, 0.11) },
      objects: [
        plane(0, material({ kind: 'diffuse', color: v(0.6, 0.6, 0.62) })),
        sphere(v(0, 0.6, 0), 0.6, material({ kind: 'glass', color: v(1, 1, 1), ior: 1.45 })),
        sphere(v(0, 0.6, 0), 0.35, material({ kind: 'metal', color: v(0.9, 0.9, 0.95), roughness: 0.01 })),
        sphere(v(0, 4.5, 0), 1.0, material({ kind: 'light', color: v(1, 1, 1), emission: 30 }))
      ]
    };
  }

  var SCENES = {
    studio: studioScene,
    glass: glassScene,
    dome: domeScene
  };

  return {
    v: v,
    add: add,
    sub: sub,
    mul: mul,
    dot: dot,
    cross: cross,
    normalize: normalize,
    length: length,
    reflect: reflect,
    refract: refract,
    mulberry32: mulberry32,
    sphere: sphere,
    plane: plane,
    material: material,
    camera: camera,
    intersect: intersect,
    trace: trace,
    createImage: createImage,
    renderBand: renderBand,
    toRGBA: toRGBA,
    meanLuminance: meanLuminance,
    scenes: SCENES
  };
});
