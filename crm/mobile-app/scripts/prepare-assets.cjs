const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const assetsDir = path.join(__dirname, "..", "assets");
const source = path.resolve(__dirname, "../../public/ciu-seal-color.svg");
const icon = path.join(assetsDir, "ciu-seal.png");

async function main() {
  if (!fs.existsSync(source)) {
    throw new Error("Official CIU seal SVG is missing: " + source);
  }
  fs.mkdirSync(assetsDir, { recursive: true });
  await sharp(source)
    .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(icon + ".tmp.png");
  fs.renameSync(icon + ".tmp.png", icon);
  console.log("Prepared CIU seal PNG at " + icon);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
