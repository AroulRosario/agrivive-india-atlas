(() => {
  const elem = id => document.getElementById(id);
  const connect = elem('lamp-connect');
  const disconnect = elem('lamp-disconnect');
  const all = elem('lamp-all');
  const variant = elem('lamp-variant');
  const variantRow = elem('lamp-variant-row');
  const controls = elem('lamp-controls');
  const status = elem('lamp-status');
  const dim = elem('lamp-dim');
  const bluetooth = navigator.bluetooth;
  const serviceId = 0xffe0;
  const commandId = 0xffe1;
  let device, characteristic, shifted, busy = false;

  function disconnected() {
    characteristic = undefined;
    controls.disabled = disconnect.disabled = true;
    connect.disabled = all.disabled = !bluetooth;
    variantRow.hidden = true;
    variant.value = '';
    status.textContent = 'Lamp disconnected.';
  }

  async function write(bytes) {
    const target = characteristic;
    if (!target || !device.gatt.connected) throw new Error('Connect the lamp first.');
    const frame = Uint8Array.from(bytes);
    if (target.properties.write) await target.writeValueWithResponse(frame);
    else if (target.properties.writeWithoutResponse) await target.writeValueWithoutResponse(frame);
    else throw new Error('The selected device does not accept lamp commands.');
  }

  async function apply(bytes, description) {
    if (busy || !characteristic) return;
    busy = controls.disabled = true;
    try {
      await write(bytes);
      if (characteristic) status.textContent = description + ' command sent to ' + device.name + '.';
    } catch (error) {
      if (characteristic) status.textContent = error.message;
    } finally {
      busy = false;
      controls.disabled = !characteristic;
    }
  }

  async function chooseLamp(showAll) {
    if (busy) return;
    busy = connect.disabled = all.disabled = true;
    status.textContent = 'Choose your lamp in Chrome’s Bluetooth picker.';
    let stage = 'Bluetooth picker';
    try {
      device = await bluetooth.requestDevice(showAll
        ? {acceptAllDevices:true, optionalServices:[serviceId]}
        : {filters:[{namePrefix:'LEDDMX'},{namePrefix:'LED DMX'},{services:[serviceId]}], optionalServices:[serviceId]});
      stage = 'Connecting to ' + (device.name || 'the selected device');
      status.textContent = stage + '…';
      const model = /^LED\s*DMX[-_ ]?(0[0-4])/i.exec(device.name || '');
      shifted = model ? ['02','04'].includes(model[1]) : undefined;
      const selected = device;
      selected.addEventListener('gattserverdisconnected', () => {
        if (device === selected) disconnected();
      }, {once:true});
      const server = await selected.gatt.connect();
      stage = 'Checking LED DMX Bluetooth service';
      const service = await server.getPrimaryService(serviceId);
      characteristic = await service.getCharacteristic(commandId);
      stage = 'Initializing the lamp controller';
      await new Promise(resolve => setTimeout(resolve, 300));
      const now = new Date();
      // Documented LED LAMP initialization for controllers with factory credentials.
      await write([0x2a,2,0xa1,0x23,0x45,0x67,((now.getDay() || 7)<<5)|now.getHours(),now.getMinutes(),0xaf]);
      disconnect.disabled = false;
      variantRow.hidden = shifted !== undefined;
      controls.disabled = shifted === undefined;
      status.textContent = shifted === undefined
        ? 'LED DMX service connected. Choose the exact variant before sending lighting commands.'
        : 'Bluetooth connected · ' + selected.name + '. Use On or Off to verify the response.';
    } catch(error) {
      device?.gatt?.disconnect();
      disconnected();
      status.textContent = stage + ' · ' + error.name + ': ' + error.message + (stage === 'Bluetooth picker' ? ' Try Find other Bluetooth devices if yours was missing.' : ' Quit LED LAMP completely and check you selected the right device.');
    } finally {
      busy = false;
      connect.disabled = all.disabled = Boolean(characteristic) || !bluetooth;
    }
  }

  connect.onclick = () => chooseLamp(false);
  all.onclick = () => chooseLamp(true);
  variant.onchange = () => {
    shifted = variant.value ? variant.value === 'shifted' : undefined;
    controls.disabled = !characteristic || shifted === undefined;
    status.textContent = shifted === undefined ? 'Choose your LED DMX variant.' : 'Variant selected. Use On or Off to verify the response.';
  };

  disconnect.onclick = () => { device?.gatt?.disconnect(); disconnected(); };
  function power(on) {
    const value = on ? 1 : 0;
    return apply(shifted ? [0x7b,4,value,255,255,255,255,255,0xbf]
                          : [0x7b,4,4,value,255,255,255,255,0xbf], on ? 'On' : 'Off');
  }
  elem('lamp-on').onclick = () => power(true);
  elem('lamp-off').onclick = () => power(false);
  elem('lamp-apply').onclick = () => {
    const hex = elem('lamp-color').value.slice(1);
    const rgb = [0,2,4].map(index => parseInt(hex.slice(index,index+2),16));
    return apply(shifted ? [0x7b,7,...rgb,0,255,255,0xbf]
                          : [0x7b,255,7,...rgb,0,255,0xbf], 'Colour');
  };
  dim.oninput = () => { elem('lamp-level').textContent = dim.value + '%'; };
  dim.onchange = () => {
    const value = Number(dim.value);
    return apply(shifted ? [0x7b,9,value,255,255,255,255,255,0xbf]
                          : [0x7b,255,9,Math.floor(value*32/100),value,255,255,255,0xbf], 'Dim');
  };
  window.addEventListener('pagehide',()=>device?.gatt?.disconnect());
  if (!bluetooth) {
    connect.disabled = all.disabled = true;
    status.textContent = 'Bluetooth is unavailable in this browser. Open the same URL directly in desktop Google Chrome and enable Bluetooth.';
  }
})();
