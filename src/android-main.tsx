import React from "react";
import { createRoot } from "react-dom/client";
import { NeedleApp } from "@/components/player/needle-app";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Needle root element was not found.");

createRoot(root).render(
  <React.StrictMode>
    <NeedleApp />
  </React.StrictMode>,
);
