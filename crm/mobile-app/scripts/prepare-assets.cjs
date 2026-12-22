const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const assetsDir = path.resolve(__dirname, "../assets");
const source = path.join(assetsDir, "ciu-logo.png");
const squareLogo = path.join(assetsDir, "ciu-logo-square.png");

async function main() {
  if (!fs.existsSync(source) || fs.statSync(source).size < 1024) {
    throw new Error("The official CIU logo from CRM Settings is missing: " + source);
  }

  await sharp(source)
    .resize(512, 512, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toFile(squareLogo + ".tmp.png");

  fs.renameSync(squareLogo + ".tmp.png", squareLogo);
  console.log("Verified official CIU logo and generated square app-icon asset.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
