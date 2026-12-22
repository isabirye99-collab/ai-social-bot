const path = require("node:path");

module.exports = ({ config }) => ({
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
});
