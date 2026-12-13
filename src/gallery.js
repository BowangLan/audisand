import { audisand, granularScene } from "./scene.js"
import { jellyfish } from "./jellyfish.js"
import { sunArch } from "./sun-arch.js"
import { galaxy } from "./galaxy.js"
import { fleet, jumpship } from "./fleet.js"
import { lattice, radiant } from "./radiant.js"
import { standard, spire } from "./relics.js"

// Keep only factories here. All scenes share the renderer and a single clock.
export const scenes = [
  { name: "Whale", createObjects: audisand, granularScene, skyStyle: 0 },
  { name: "Jellyfish", createObjects: jellyfish, skyStyle: 1 },
  { name: "Sun Arch", createObjects: sunArch, skyStyle: 2 },
  { name: "Singularity", createObjects: galaxy, skyStyle: 4 },
  { name: "Solar Fleet", createObjects: fleet, skyStyle: 5 },
  { name: "Radiant", createObjects: radiant, skyStyle: 3 },
  { name: "Lattice", createObjects: lattice, skyStyle: 3 },
  { name: "Jumpship", createObjects: jumpship, skyStyle: 6 },
  { name: "Standard", createObjects: standard, skyStyle: 5 },
  { name: "Spire", createObjects: spire, skyStyle: 2 },
]
