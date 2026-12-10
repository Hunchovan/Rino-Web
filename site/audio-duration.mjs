export function formatAudioDuration(seconds) {
  const duration = Math.round(seconds);
  const hours = Math.floor(duration / 3600);
  const minutes = Math.floor(duration / 60) % 60;
  const remainder = duration % 60;
  return [hours && `${hours}h`, (minutes || hours) && `${minutes}m`, `${remainder}s`].filter(Boolean).join(" ");
}

export function readAudioDuration(file, onResult) {
  const url = URL.createObjectURL(file);
  const audio = new Audio();
  let finished = false;
  const finish = seconds => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    onResult(seconds);
  };
  const update = () => {
    if (Number.isFinite(audio.duration) && audio.duration > 0) finish(Math.max(1, Math.round(audio.duration)));
  };
  const timeout = setTimeout(() => finish(null), 12000);
  audio.preload = "metadata";
  audio.onloadedmetadata = update;
  audio.ondurationchange = update;
  audio.onerror = () => finish(null);
  audio.src = url;
  return () => {
    finished = true;
    clearTimeout(timeout);
    audio.onloadedmetadata = audio.ondurationchange = audio.onerror = null;
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  };
}
