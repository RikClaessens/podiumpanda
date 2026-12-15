import { useEffect, useRef, useState } from "react";

type SampleHandler = (samples: Float32Array, sampleRate: number) => void;

export function useMicrophone(onStop: () => void) {
  const [status, setStatus] = useState<"idle" | "requesting" | "listening">("idle");
  const [hasMicAccess, setHasMicAccess] = useState(false);
  const [error, setError] = useState("");
  const resources = useRef<{ stream: MediaStream; context: AudioContext; timer: number } | null>(
    null,
  );
  const generation = useRef(0);

  function release() {
    generation.current++;
    const active = resources.current;
    resources.current = null;
    if (!active) return;
    window.clearInterval(active.timer);
    for (const track of active.stream.getTracks()) {
      track.onended = null;
      track.stop();
    }
    closeContext(active.context);
  }

  useEffect(() => () => release(), []);

  useEffect(() => {
    let permission: PermissionStatus | null = null;
    let active = true;
    const update = () => setHasMicAccess(permission?.state === "granted");
    void navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((result) => {
        if (!active) return;
        permission = result;
        update();
        permission.addEventListener("change", update);
      })
      .catch((permissionError: unknown) => {
        console.warn("Could not read microphone permission.", permissionError);
      });
    return () => {
      active = false;
      permission?.removeEventListener("change", update);
    };
  }, []);

  function stop() {
    release();
    setStatus("idle");
    onStop();
  }

  async function start(onSamples: SampleHandler) {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      setError("Microphone access is unavailable. Use a supported browser on HTTPS or localhost.");
      return;
    }
    setStatus("requesting");
    const request = ++generation.current;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (request !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setHasMicAccess(true);
      context = new AudioContext();
      await context.resume();
      if (request !== generation.current) {
        stream.getTracks().forEach((track) => track.stop());
        closeContext(context);
        return;
      }
      const analyser = context.createAnalyser();
      analyser.fftSize = 8192;
      context.createMediaStreamSource(stream).connect(analyser);
      const sampleRate = context.sampleRate;
      const samples = new Float32Array(analyser.fftSize);
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        onSamples(samples, sampleRate);
      }, 100);
      resources.current = { stream, context, timer };
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          stop();
          setError("The microphone stopped. Please start listening again.");
        };
      }
      setStatus("listening");
    } catch (startError) {
      stream?.getTracks().forEach((track) => track.stop());
      if (context) closeContext(context);
      if (request !== generation.current) return;
      console.warn("Could not start the microphone.", startError);
      setStatus("idle");
      if (startError instanceof DOMException && startError.name === "NotAllowedError") {
        setHasMicAccess(false);
        setError(
          "Microphone access was blocked. Allow it in your browser settings, then try again.",
        );
      } else {
        setError("The panda couldn't hear your microphone. Check your device and try again.");
      }
    }
  }

  return { status, hasMicAccess, error, start, stop };
}

function closeContext(context: AudioContext) {
  if (context.state === "closed") return;
  void context.close().catch((error: unknown) => {
    console.warn("Could not close the microphone audio context.", error);
  });
}
