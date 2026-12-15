type AppDefinition = {
  to:
    | "/apps/metronome"
    | "/apps/tuner"
    | "/apps/decibel-meter"
    | "/apps/tone-generator"
    | "/apps/transposition"
    | "/apps/click-track"
    | "/apps/stage-planner"
    | "/apps/run-sheet"
    | "/apps/wheel-of-fortune";
  name: string;
};

export const apps = [
  {
    to: "/apps/tuner",
    name: "Tuner",
  },
  {
    to: "/apps/decibel-meter",
    name: "Decibel meter",
  },
  {
    to: "/apps/metronome",
    name: "Metronome",
  },
  {
    to: "/apps/click-track",
    name: "Click Track",
  },
  {
    to: "/apps/tone-generator",
    name: "Tone generator",
  },
  {
    to: "/apps/transposition",
    name: "Transposition",
  },
  {
    to: "/apps/stage-planner",
    name: "Stage planner",
  },
  {
    to: "/apps/run-sheet",
    name: "Run sheet",
  },
  {
    to: "/apps/wheel-of-fortune",
    name: "Wheel of fortune",
  },
] satisfies AppDefinition[];
