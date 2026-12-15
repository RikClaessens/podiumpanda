import { createFileRoute } from "@tanstack/react-router";
import { DecibelMeter } from "../components/decibel-meter";

export const Route = createFileRoute("/apps/decibel-meter")({
  component: DecibelMeter,
  ssr: false,
});
