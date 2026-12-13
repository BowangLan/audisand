// Pack the page for offline use, including file:// URLs.
const html = await Bun.file("src/page.html").text()
const { outputs, logs } = await Bun.build({ entrypoints: ["src/main.js"], format: "iife" })
if (!outputs.length) throw new AggregateError(logs)
const code = await outputs[0].text()
await Bun.write(
  "index.html",
  html.replace("/* bundle */", () => code),
)
