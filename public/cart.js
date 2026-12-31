import { cartUrl } from "./filaments.js";

const url = cartUrl(location.hash);
if (url) location.replace(url);
else document.querySelector("[role=status]").textContent = "Invalid filament link. Choose one to four distinct PLA Basic colors.";
