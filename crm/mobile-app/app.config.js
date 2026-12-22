module.exports = ({ config }) => ({
  ...config,
  icon: "./assets/ciu-logo.png",
  splash: {
    ...config.splash,
    image: "./assets/ciu-logo.png",
    resizeMode: "contain",
    backgroundColor: "#ffffff"
  },
  android: {
    ...config.android,
    adaptiveIcon: {
      ...config.android?.adaptiveIcon,
      foregroundImage: "./assets/ciu-logo.png",
      backgroundColor: "#ffffff"
    }
  }
});
