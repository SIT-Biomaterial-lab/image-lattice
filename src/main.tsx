import React from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import "@fontsource/zen-maru-gothic/400.css";
import "@fontsource/zen-maru-gothic/500.css";
import "@fontsource/zen-maru-gothic/700.css";
import "@/styles.css";
import { Toaster } from "@/components/ui/sonner";

const rootElement = document.getElementById("root");
if (rootElement) {
	createRoot(rootElement).render(
		<React.StrictMode>
			<App />
			<Toaster />
		</React.StrictMode>,
	);
}
