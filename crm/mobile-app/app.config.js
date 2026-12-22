const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

module.exports = async ({ config }) => {
  const assetsDir = path.join(__dirname, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });

  // Expo requires PNG files for native launcher, adaptive, and splash artwork.
  // Convert the university's approved vector seal during config evaluation so
  // the native build uses the real seal rather than the placeholder letter icon.
  const source = path.resolve(__dirname, "../public/ciu-seal-color.svg");
  const icon = path.join(assetsDir, "ciu-seal.png");
  await sharp(source).resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(icon);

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
