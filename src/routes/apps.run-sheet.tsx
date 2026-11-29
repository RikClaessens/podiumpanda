import { createFileRoute } from "@tanstack/react-router";
import { StandaloneRunSheet } from "../components/standalone-run-sheet";

export const Route = createFileRoute("/apps/run-sheet")({
  component: StandaloneRunSheet,
  ssr: false,
});
