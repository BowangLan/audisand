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
| Scatter grains | Hold still for a moment, then drag | Long press, then drag |
| Pause or resume | Space | Play or pause button |
| Reset camera | R | Circular arrow |
| Fullscreen | F when available | Fullscreen button when available |

Open **Adjust** to change dispersal, wind direction and strength, and motion speed. The speaker turns on an optional, synthesized ambient soundscape. Reduced motion starts the scene paused. The camera stays interactive.

## Wind erosion

Choose **Dissolve** to strip grains from the whale, planet, moons, and orbital rings over ten seconds at normal speed. Choose **Reform** at any point to reverse the sweep. The surrounding dust and waves keep moving.

Use **Adjust → Dispersal** to scrub through the breakup. Try 45% and orbit around the exposed edge. Negative **Wind** reverses the direction of erosion. **Motion speed** changes both swimming and erosion. With reduced motion enabled and playback paused, the button jumps to the end of the effect.

![The whale's tail dispersing into two streams of glowing sand with the lens and wind controls open](assets/controls.jpg)

## Lens

Try **Adjust → Aperture** at **f/1.4**, then click the planet and the whale in turn. A wide aperture gives shallow focus. Move toward **f/22** for a sharper background.

A click or tap selects a position in the 3D scene. The camera keeps that position in focus while you orbit and zoom. Moving grains can pass through the focus plane. **Focus distance** locks a fixed distance from the camera, measured in scene units (u). **Auto focus** returns to following the orbit center. The controls also work while paused.

## Development

Edit the files in [src](src) and run `bun build.js` from the project root to regenerate the standalone page. No package installation is required.

- [whale.js](src/whale.js) samples parametric surfaces to position and light individual grains.
- [shaders.js](src/shaders.js) animates the whale, sand currents, and orbital bodies. A noise field determines when each grain breaks free and follows a curling path downwind. Depth-dependent point sprites and bloom give the grains a photographic appearance.
- [renderer.js](src/renderer.js) draws the dense cores of packed grains into the depth buffer before adding their glints and airborne trails.
- [main.js](src/main.js) handles gestures, settings, and simulation time. [sound.js](src/sound.js) generates audio on demand.

The visual reference was [Imaginary Forces’ Foundation season 2 title sequence](https://imaginaryforces.com/project/foundation-season-2). All geometry, particles, and sound are generated locally.

Created in [T3 Code](https://t3.codes).
