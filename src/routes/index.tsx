import { createFileRoute } from "@tanstack/react-router";
import { NeedleApp } from "@/components/player/needle-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <NeedleApp />;
}
