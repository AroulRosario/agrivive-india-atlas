(() => {
  const elem = id => document.getElementById(id);
  const player = elem('speaker-player');
  const volume = elem('speaker-volume');
  const status = elem('speaker-status');
  let objectUrl;
  let context, tone;
  function halt() {
    player.pause();
    if (tone) { tone.stop(); tone = null; }
  }
  function syncVolume() {
    player.volume = Number(volume.value) / 100;
    elem('speaker-level').textContent = volume.value + '%';
  }
  volume.oninput = syncVolume;
  syncVolume();
  elem('speaker-stop').onclick = () => { halt(); status.textContent = 'Audio stopped.'; };
  elem('speaker-test').onclick = async () => {
    halt();
    const button = elem('speaker-test');
    button.disabled = true;
    try {
      context ||= new AudioContext();
      await context.resume();
      const start = context.currentTime;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const amplitude = 0.18 * player.volume;
      oscillator.frequency.value = 440;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(amplitude, start + .05);
      gain.gain.linearRampToValueAtTime(amplitude, start + .6);
      gain.gain.linearRampToValueAtTime(0, start + .8);
      oscillator.connect(gain).connect(context.destination);
      oscillator.onended = () => {
        oscillator.disconnect(); gain.disconnect();
        if (tone === oscillator) {
          tone = null;
          status.textContent = 'Test tone sent to the Mac’s current audio output.';
        }
      };
      tone = oscillator;
      oscillator.start();
      oscillator.stop(start + .8);
      status.textContent = 'Playing a short test tone…';
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  };
  elem('speaker-file').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    halt();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    player.src = objectUrl;
    player.hidden = false;
    try { await player.play(); status.textContent = 'Playing ' + file.name; }
    catch (error) { status.textContent = 'Playback could not start: ' + error.message; }
  };
  window.addEventListener('pagehide', () => {
    halt();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
})();
