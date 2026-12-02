(() => {
  const elem = id => document.getElementById(id);
  const connect = elem('lamp-connect');
  const disconnect = elem('lamp-disconnect');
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
    connect.disabled = !bluetooth;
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

  connect.onclick = async () => {
    if (busy) return;
    busy = connect.disabled = true;
    status.textContent = 'Choose your lamp in Chrome’s Bluetooth picker.';
    try {
      device = await bluetooth.requestDevice({
        filters: [{namePrefix:'LEDDMX'}, {namePrefix:'LED DMX'}],
        optionalServices: [serviceId]
      });
      const model = /^LED\s*DMX[-_ ]?(0[0-4])(?:[-_ ]|$)/i.exec(device.name || '');
      if (!model) throw new Error('Controller variant missing from the Bluetooth name: ' + (device.name || 'unnamed device') + '.');
      shifted = ['02','04'].includes(model[1]);
      const selected = device;
      selected.addEventListener('gattserverdisconnected', () => {
        if (device === selected) disconnected();
      }, {once:true});
      const server = await selected.gatt.connect();
      const service = await server.getPrimaryService(serviceId);
      characteristic = await service.getCharacteristic(commandId);
      await new Promise(resolve => setTimeout(resolve, 300));
      const now = new Date();
      // Documented LED LAMP initialization for controllers with factory credentials.
      await write([0x2a,2,0xa1,0x23,0x45,0x67,((now.getDay() || 7)<<5)|now.getHours(),now.getMinutes(),0xaf]);
      controls.disabled = disconnect.disabled = false;
      status.textContent = 'Bluetooth connected · ' + selected.name + '. Use On or Off to verify the response.';
    } catch(error) {
      device?.gatt?.disconnect();
      disconnected();
      status.textContent = error.message + ' Close LED LAMP if it is holding the Bluetooth connection.';
    } finally {
      busy = false;
      connect.disabled = Boolean(characteristic) || !bluetooth;
    }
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
    connect.disabled = true;
    status.textContent = 'Open this HTTPS page in desktop Chrome with Bluetooth enabled.';
  }
})();
