# Photon

**A path tracer, written from scratch in JavaScript, running in your browser tab.**

[![Live demo](https://img.shields.io/badge/live%20demo-sravan793.github.io%2Fphoton-6e40c9?style=for-the-badge)](https://sravan793.github.io/photon/)
[![tests](https://github.com/sravan793/photon/actions/workflows/ci.yml/badge.svg)](https://github.com/sravan793/photon/actions/workflows/ci.yml)
[![dependencies](https://img.shields.io/badge/dependencies-none-2ea44f?style=for-the-badge)](#)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)

**[Watch it render →](https://sravan793.github.io/photon/)**

---

## What this is

No WebGL. No shaders. No libraries. A physically-based renderer in plain JavaScript that runs on one CPU thread, fires millions of rays, and shows you the picture getting cleaner as it goes.

You get real refraction through glass, blurred reflections on metal, soft shadows, colour bleeding between surfaces, and a tone-mapped image. It's the same maths a production renderer uses, written out by hand in about 460 lines.

## How a path tracer works

1. For each pixel, shoot a ray from the camera into the scene.
2. Find the nearest thing it hits.
3. At that hit, decide what the surface does: a diffuse surface scatters the ray in a random direction, a metal surface reflects it (with a little blur), glass refracts it according to Snell's law.
4. Repeat, up to a depth of a few bounces.
5. The colour of the pixel is the average of what all those rays collected. Averaging many samples is what turns noise into an image.

That's it. The quality comes from doing it honestly.

## The interesting parts

**Glass with Fresnel.** At a refractive boundary, the code doesn't guess between reflection and refraction — it computes the Fresnel term with Schlick's approximation and picks probabilistically. That's why you can see the reflection of the room *and* the refracted world behind the sphere at the same time.

**Direct light sampling.** Waiting for a random bounce to happen to hit a light is hopeless. Every diffuse hit instead samples a random point on each light, sends one shadow ray, and weights the result by the geometry term. This is the difference between a usable image at 30 samples per pixel and a snowstorm.

**Progressive accumulation.** The renderer keeps a floating-point colour buffer plus a per-pixel sample count, and adds one pass at a time. The page draws after every pass, so you watch it converge instead of waiting for a finished frame.

**Tone mapping.** Raw radiance is unbounded, so values go through a Reinhard curve and then a 2.2 gamma correction before they're allowed on screen.

## Layout

```
index.html                the viewer: canvas, progressive loop, controls
src/raytracer.js          the engine (UMD: window.Photon or require)
test/raytracer.test.js    27 tests: vector maths, intersections, camera,
                          light sampling, determinism, output pipeline
.github/workflows/ci.yml  runs the tests on every push
```

## Run it

Open `index.html` in a browser.

```bash
node test/raytracer.test.js
```

## Use the engine directly

```js
const Photon = require('./src/raytracer.js');

const scene = Photon.scenes.glass();
const cam = Photon.camera({
  from: Photon.v(0, 1.7, 4.9),
  at: Photon.v(0, 0.95, 0),
  fov: 45,
  aspect: 16 / 9
});

const img = Photon.createImage(640, 360);
for (let pass = 0; pass < 64; pass++) {
  Photon.renderBand(img, scene, cam, 0, { bands: 1, pass, seed: 1, maxDepth: 7 });
}

const rgba = Photon.toRGBA(img, { exposure: 1.05 }); // Uint8ClampedArray
```

`renderBand` exists so a browser can render a horizontal slice per animation frame and stay responsive; pass `bands: 1` to render everything at once.

## What it doesn't do yet

- One CPU thread, no Web Workers — it's roughly a million rays a second, so it's a demo, not a render farm
- No textures, meshes or triangle intersection; the scene is spheres and planes
- No next-event sampling for specular surfaces, so glass and metal use brute force bounces
- No denoiser. The noise is real, and it goes away with samples

## License

MIT — see [LICENSE](LICENSE).

---

Built by [Sravan Samudrala](https://github.com/sravan793).
