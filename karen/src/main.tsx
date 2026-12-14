import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

// (No StrictMode on purpose: its dev-only double-mount would start the interview twice.)
createRoot(document.getElementById("root")!).render(<App />);
