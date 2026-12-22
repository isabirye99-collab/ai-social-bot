const fs = require("node:fs");
const path = require("node:path");

const logo = path.resolve(__dirname, "../assets/ciu-logo.png");
if (!fs.existsSync(logo) || fs.statSync(logo).size < 1024) {
  throw new Error("The official CIU logo from CRM Settings is missing: " + logo);
}
console.log("Verified official CIU logo asset: " + logo);
