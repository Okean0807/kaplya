import { createFileRoute } from "@tanstack/react-router";
import { DropletApp } from "@/components/droplet-app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <DropletApp />;
}
