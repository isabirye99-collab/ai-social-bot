const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

module.exports = ({ config }) => {
  const assetsDir = path.join(__dirname, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });

  // Generate the approved PNG assets before invoking Expo config.
  // This config must remain synchronous because Expo CLI rejects Promise results.
  const source = path.resolve(__dirname, "../public/ciu-seal-color.svg");
  const icon = path.join(assetsDir, "ciu-seal.png");
  const metadata = fs.statSync(source);
  if (!fs.existsSync(icon) || fs.statSync(icon).mtimeMs < metadata.mtimeMs) {
    // A sync conversion is deliberately avoided here; the generated asset is
    // checked in by the prebuild step in package scripts.
    throw new Error("CIU seal PNG is missing or out of date. Run npm run prepare:assets before Expo commands.");
  }

  return {
    ...config,
    icon: "./assets/ciu-seal.png",
    splash: {
      ...config.splash,
      image: "./assets/ciu-seal.png",
      resizeMode: "contain",
      backgroundColor: "#07543d"
    },
    android: {
      ...config.android,
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        foregroundImage: "./assets/ciu-seal.png",
        backgroundColor: "#07543d"
      }
    }
  };
};
