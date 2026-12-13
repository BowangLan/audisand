// Slow beating partials and filtered surf. The audio graph only exists
// after the listener turns sound on.
export function atmosphere() {
  const ctx = new AudioContext()
  const bus = ctx.createGain()
  bus.gain.value = 0
  bus.connect(ctx.destination)
  function modulate(param, rate, amount) {
    const lfo = ctx.createOscillator(),
      gain = ctx.createGain()
    lfo.frequency.value = rate
    gain.gain.value = amount
    lfo.connect(gain).connect(param)
    lfo.start()
  }
  const chord = [55, 82.405, 110, 110.25, 164.81, 220, 277.18, 329.63, 493.88]
  chord.forEach((freq, i) => {
    const tone = ctx.createOscillator(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    tone.frequency.value = freq
    gain.gain.value = 0.092 / (1 + i * 0.59)
    pan.pan.value = 0.55 * Math.sin(i * 3.8)
    modulate(gain.gain, 0.023 + 0.011 * i, gain.gain.value * 0.93)
    modulate(tone.detune, 0.031 + i * 0.005, 3.1)
    tone.connect(gain).connect(pan).connect(bus)
    tone.start()
  })
  const waves = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    volume = ctx.createGain()
  waves.buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate)
  const samples = waves.buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  waves.loop = true
  volume.gain.value = 0.11
  filter.frequency.value = 400
  modulate(filter.frequency, 0.066, 220)
  waves.connect(filter).connect(volume).connect(bus)
  waves.start()
  let timer
  return (enabled) => {
    clearTimeout(timer)
    if (enabled) ctx.resume()
    bus.gain.setTargetAtTime(enabled ? 0.56 : 0, ctx.currentTime, enabled ? 0.8 : 0.16)
    if (!enabled) timer = setTimeout(() => ctx.suspend(), 1100)
  }
}
