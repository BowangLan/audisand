# Audisand

Orbit a whale sculpted from moving grains of sand. Shift focus to the planet above it, then send a gust of wind through both.

![A gold and turquoise whale dissolves into a cloud of sand and reforms beneath a crescent planet](assets/audisand.gif)

## Run it

Open [index.html](index.html) on GitHub and choose **Download raw file**. Open the downloaded file in a browser with WebGL 2 enabled. Everything runs offline, including the ambient sound.

Press **W** to start the wind, then **Space** to pause halfway through. Drag to orbit the suspended grains.

## Controls

| Action | Mouse or keyboard | Touch |
| --- | --- | --- |
| Focus on a point | Click | Tap |
| Resume auto focus | A | Adjust → Auto focus |
| Orbit | Drag or arrow keys | Drag |
| Zoom | Wheel or + / − | Pinch |
| Pan | Shift-drag or right-drag | Drag with two fingers |
| Dissolve or reform | W | Dissolve or Reform |
| Toggle granular physics | G | Adjust → Granular physics |
| Release or reset simulated sand | W in physics mode | Drop or Repack |
| Scatter grains | Hold still for a moment, then drag | Long press, then drag |
| Pause or resume | Space | Play or pause button |
| Reset camera | R | Circular arrow |
| Fullscreen | F when available | Fullscreen button when available |

Open **Adjust** to change dispersal, wind direction and strength, and motion speed. The speaker turns on an optional, synthesized ambient soundscape. Reduced motion starts the scene paused. The camera stays interactive.

## Granular physics

Press **G** or turn on **Adjust → Granular physics**. The whale starts as a suspended packing of spheres. Hold and drag while playing to loosen a patch, or press **W** to release the whole sculpture from tail to head. Once the grains land, drag through the pile to kick them up again. **Space** pauses the simulation while you orbit. **W** repacks the whale instantly. **G** returns to the swimming scene.

Try a drop with **Wind** at zero. Repack, set **Friction** to zero and drop again. The grains spread farther and the pile flattens. **Gravity** changes the downward acceleration. **Wind** drives air along the horizontal axis and changes grain velocity through drag.

This experimental mode uses a coarser whale so the CPU can resolve individual contacts offline. The torso has interior grains, and the thin fins use surface samples. The planet and background remain decorative. The programmed release removes supports. Gravity, contact forces and drag determine the motion from there. The original scene retains its reversible dispersal slider.

## Wind erosion

Choose **Dissolve** to strip grains from the whale, planet, moons, and orbital rings over ten seconds at normal speed. Choose **Reform** at any point to reverse the sweep. The surrounding dust and waves keep moving.

Use **Adjust → Dispersal** to scrub through the breakup. Try 45% and orbit around the exposed edge. Negative **Wind** reverses the direction of erosion. **Motion speed** changes both swimming and erosion. With reduced motion enabled and playback paused, the button jumps to the end of the effect.

![The whale's tail dispersing into two streams of glowing sand with the lens and wind controls open](assets/controls.jpg)

## Lens

Try **Adjust → Aperture** at **f/1.4**, then click the planet and the whale in turn. A wide aperture gives shallow focus. Move toward **f/22** for a sharper background.

A click or tap selects a position in the 3D scene. The camera keeps that position in focus while you orbit and zoom. Moving grains can pass through the focus plane. **Focus distance** locks a fixed distance from the camera, measured in scene units (u). **Auto focus** returns to following the orbit center. The controls also work while paused.

## Development

Edit the files in [src](src) and run `bun build.js` from the project root to regenerate the standalone page. No package installation is required.

Run `bun test` to check geometry, materials, transforms, collisions, settling, brush release and repacking.

### Granular solver

[dem.js](src/dem.js) implements a 3D discrete element method with equal-mass spheres. A uniform grid finds nearby pairs. Normal springs and dampers resolve overlap. Each active contact retains tangential displacement and relative rotation for friction, rolling and twisting resistance. Static walls use the same contact law. Coefficients use scene units and have not been calibrated against a measured sand sample.

```js
import { granularSystem } from "./src/dem.js"

const physics = granularSystem([0, 0.1, 0, 0.01, 0.15, 0], {
  radius: 0.02,
  gravity: [0, -0.85, 0],
  friction: 0.65,
})
physics.air[0] = -0.1
physics.advance(1 / 60)
```

- `physics.position`, `physics.velocity` and `physics.spin` store XYZ triples starting at `3 * i` for grain `i`. `physics.fixed[i]` holds a grain in place when set to 1. `physics.reset(true)` restores the initial positions, clears motion and contact memory, and holds all grains.
- `physics.min` and `physics.max` define the six bounding planes. `physics.gravity` is an acceleration vector. `physics.drag` controls the response to `physics.air`. `physics.friction` limits sliding force and `physics.rolling` limits contact torque.
- `physics.step()` integrates one `stepSeconds` interval of 1/240 second. `physics.advance(seconds)` accumulates elapsed time and limits catch-up to 12 steps per call. Long frames can slow the simulation.
- [sand.js](src/sand.js) packs the whale. In the default packing, `sand.physics.count` is 5,851 and `sand.skinCount` is 2,389. Their difference gives 3,462 interior grains. `sand.object.geometry.data` is the render buffer derived from the solver. [sand-shaders.js](src/sand-shaders.js) shades each sphere and writes its curved depth for occlusion and focus.


## Particle objects

[scene.js](src/scene.js) assembles the five objects in draw order. [whale.js](src/whale.js) defines the whale's surface and swimming motion. [environment.js](src/environment.js) generates the planet, sand, streams and dust from a shared seed buffer. The renderer has no built-in list of subjects.

To try a different scene, add `import { rings } from "../examples/rings.js"` in [main.js](src/main.js), set `const setup = { createObjects: rings }` and run `bun build.js`. The [rings example](examples/rings.js) uses one geometry buffer and two independent materials.

For a standalone scene, give [renderer.js](src/renderer.js) a canvas and an array of objects. This example assumes the module is in the project root.

```js
import { renderer } from "./src/renderer.js"
import { particleObject, surfaceGeometry } from "./src/particles.js"
import { particleMaterial } from "./src/material.js"

const geometry = surfaceGeometry([{
  count: 80000,
  sample(u, v) {
    const angle = 2 * Math.PI * u
    const z = 2 * v - 1
    const radius = Math.sqrt(1 - z * z)
    return [radius * Math.cos(angle), radius * Math.sin(angle), z]
  },
}])
const pearl = particleObject({
  geometry,
  scale: 0.65,
  material: particleMaterial({ lightColor: [0.6, 0.9, 1], shininess: 32 }),
})
const scene = renderer(document.querySelector("canvas"), [pearl])
scene.resize(960, 640)
scene.render()
```

- `patch.sample(u, v)` returns `[x, y, z, highlight = 0, brightness = 1]` for parameters in `[0, 1]`. [particles.js](src/particles.js) derives normals from tangents. Set `patch.flip` to reverse them, `patch.mapU` to redistribute samples or `patch.weight` to supply an animation weight.
- `object.geometry.data` stores ten floats per surface grain in shader input order, `point.xyz`, `pattern.xy`, `normal.xyz`, `seed` and `weight`. The procedural alternative `seedGeometry(count)` stores only `seed.xyzw` and requires a compatible `object.vertex` shader. `object.count` selects a prefix of the buffer.
- `object.position`, `object.rotation` (XYZ radians), `object.scale` (positive, uniform), `object.visible` and `object.material` are read on each draw. Reuse a geometry or material by passing the same instance. Use `particleMaterial({ ...pearl.material, sparkle: 0 })` for an independent copy.
- `object.packed` enables the depth-writing core pass. `object.erodes` follows `state.scatter`. `object.shedding` controls spontaneous surface drift. For custom motion, pass `surfaceVertex(motion)` from [shaders.js](src/shaders.js) as `object.vertex`. The whale's `swim` function shows the local-space deformation hook.
- Call `scene.render(state)` after edits or once per animation frame. `state.time` is in seconds and `state.scatter` runs from 0 to 1. Use `scene.setObjects(next)` when changing membership, draw order, geometry or vertex shaders. Static geometry uploads once per instance. For a dynamic buffer, initialize `object.geometry.version` to zero and increment it after editing `object.geometry.data` in place. Replace the geometry instance when its size or layout changes. Call `scene.dispose()` when finished.

### Particle materials

[material.js](src/material.js) defines the defaults and generates the GLSL uniform layout. Each `object.material` field maps to the corresponding `uMaterial` field. RGB triples are nonnegative shader values before exposure, bloom and tone mapping. The GPU derives each grain's final `tint` from these values, its attributes and the current frame.

| Material fields on a sampled surface | Effect |
| --- | --- |
| `material.color`, `material.size`, `material.opacity`, `material.emission`, `material.falloff` | Overall RGB multiplier, disc size, opacity from 0 to 1, additive glow intensity and radial glow falloff |
| `material.baseColor`, `material.undersideColor`, `material.lightColor`, `material.highlightColor` | Surface palette, blended by orientation, light and surface markings |
| `material.ambient`, `material.diffuse`, `material.rim` | Ambient, directional and edge lighting |
| `material.reflectivity`, `material.shininess` | Specular strength and positive exponent. Larger exponents make tighter highlights. Reflections are simulated. |
| `material.sparkle`, `material.sparkleColor`, `material.sparkleSpeed`, `material.sparkleExponent` | Glint strength, tint, speed and rarity. Higher positive exponents favor fewer bright grains. |
| `material.grainVariation`, `material.sizeVariation` | Random brightness variation from 0 to 1 and random size increase |
| `material.dustColor`, `material.dustLightColor` | Dispersal palette |

The original scene uses the overall controls in the first row. The granular shader uses `material.size` for the visual radius and `sand.physics.radius` determines the collision radius. Procedural shaders use their own lighting formulas and a subset of the other fields. See [scene.js](src/scene.js) for each layer's palette.

The visual reference was [Imaginary Forces’ Foundation season 2 title sequence](https://imaginaryforces.com/project/foundation-season-2). All geometry, particles, and sound are generated locally.

Created in [T3 Code](https://t3.codes).
