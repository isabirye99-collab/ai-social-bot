module.exports = ({ config }) => ({
  ...config,
  icon: "./assets/ciu-logo-square.png",
  splash: {
    ...config.splash,
    image: "./assets/ciu-logo-square.png",
    resizeMode: "contain",
    backgroundColor: "#ffffff"
  },
  android: {
    ...config.android,
    adaptiveIcon: {
      ...config.android?.adaptiveIcon,
      foregroundImage: "./assets/ciu-logo-square.png",
      backgroundColor: "#ffffff"
    }
  }
});
