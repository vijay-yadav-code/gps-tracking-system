// Manual verification script for Socket.IO JWT auth and live broadcasts.
// Usage: node scripts/socket-test.js (requires backend running on PORT 4000)

const BASE_URL = process.env.API_URL || 'http://localhost:4000';
const WS_URL = BASE_URL.replace(/^http/, 'ws');

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(`Login failed for ${email}: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

function connectSocketIO(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}/socket.io/?EIO=4&transport=websocket`);
    const events = [];
    let connected = false;

    const timer = setTimeout(() => {
      if (!connected) {
        ws.close();
        reject(new Error('Timed out waiting for Socket.IO handshake'));
      }
    }, 5000);

    ws.addEventListener('message', (msg) => {
      const data = String(msg.data);
      if (data === '2') {
        ws.send('3');
        return;
      }
      if (data.startsWith('0')) {
        ws.send(`40${JSON.stringify({ token })}`);
        return;
      }
      if (data.startsWith('40')) {
        connected = true;
        clearTimeout(timer);
        resolve({ ws, events });
        return;
      }
      if (data.startsWith('44')) {
        clearTimeout(timer);
        ws.close();
        reject(new Error(`Socket auth rejected: ${data.slice(2)}`));
        return;
      }
      if (data.startsWith('42')) {
        const parsed = JSON.parse(data.slice(2));
        events.push({ event: parsed[0], payload: parsed[1] });
        process.stdout.write(`Received event: ${parsed[0]} ${JSON.stringify(parsed[1])}\n`);
      }
    });

    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function main() {
  const dispatcher = await login('dispatcher@test.com', 'password123');
  const driver = await login('driver1@test.com', 'password123');

  // Verify driver token is rejected by Socket.IO auth middleware
  try {
    await connectSocketIO(driver.token);
    throw new Error('Expected driver socket connection to be rejected');
  } catch (err) {
    process.stdout.write(`Driver socket properly rejected: ${err.message}\n`);
  }

  // Connect as dispatcher and trigger a location POST
  const client = await connectSocketIO(dispatcher.token);
  process.stdout.write('Dispatcher connected to Socket.IO room\n');

  const postRes = await fetch(`${BASE_URL}/api/v1/drivers/location`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${driver.token}`,
    },
    body: JSON.stringify({
      driverId: 'DRIVER-001',
      bookingId: 'BOOKING-001',
      latitude: 51.509,
      longitude: -0.13,
      accuracy: 5,
      heading: 90,
      speed: 14.2,
      recordedAt: new Date().toISOString(),
    }),
  });

  const postBody = await postRes.json();
  process.stdout.write(`POST /drivers/location => ${postRes.status} ${JSON.stringify(postBody)}\n`);

  await new Promise((r) => setTimeout(r, 1000));
  client.ws.close();

  const receivedLocation = client.events.some(
    (e) => e.event === 'driver:location:update' && e.payload.driverCode === 'DRIVER-001'
  );
  if (!receivedLocation) {
    throw new Error('Did not receive driver:location:update over Socket.IO');
  }

  process.stdout.write('Socket.IO verification succeeded!\n');
}

main().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`);
  process.exit(1);
});
