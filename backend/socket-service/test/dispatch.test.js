// Pruebas del despacho de pedidos: cercanía, ofertas y asignación atómica.
// Ejecutar con: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

// Los logs de las pruebas no deben ensuciar logs/socket-service.
process.env.LOG_DIR = path.join(os.tmpdir(), 'jd-delivery-test-logs');
process.env.LOG_LEVEL = 'error';

const { getClosestDrivers } = await import('../src/utils/distance.js');
const { addDriver, setDriverAvailable, clearDrivers, getDriver } = await import('../src/stores/driver.store.js');
const { createDispatch, clearDispatches, getDispatch } = await import('../src/stores/dispatch.store.js');
const { clearOffers, getOffersByDispatch } = await import('../src/stores/offer.store.js');
const { createAvailabilityService } = await import('../src/services/availability.service.js');
const { createDispatchService } = await import('../src/services/dispatch.service.js');
const { createAssignmentService } = await import('../src/services/assignment.service.js');
const { createOfferHandler } = await import('../src/handlers/offer.handler.js');
const { createOrderHandler } = await import('../src/handlers/order.handler.js');

const DESTINATION = { lat: -0.2, lng: -78.5 };
const ORDER = {
  orderId: 1,
  deliveryAddress: 'Calle de prueba',
  deliveryLat: DESTINATION.lat,
  deliveryLng: DESTINATION.lng
};

// Repartidores a distancias crecientes del destino (d1 es el más cercano).
const DRIVERS = [
  ['d1', { lat: -0.2, lng: -78.5 }],
  ['d2', { lat: -0.201, lng: -78.5 }],
  ['d3', { lat: -0.21, lng: -78.5 }],
  ['d4', { lat: -0.3, lng: -78.5 }],
  ['d5', { lat: -0.5, lng: -78.5 }]
];

const setup = async () => {
  clearDrivers();
  clearDispatches();
  clearOffers();

  for (const [id, location] of DRIVERS) {
    addDriver(id, location);
    setDriverAvailable(id, true);
  }

  const sent = [];
  const sendToWebSocket = async (message) => { sent.push(message); };

  const dispatchService = createDispatchService({
    availabilityService: createAvailabilityService(),
    sendToWebSocket,
    expiresIn: 60_000,
    batchSize: 3
  });
  const assignmentService = createAssignmentService({ sendToWebSocket });
  const offerHandler = createOfferHandler({
    onAccepted: (offer, dispatch) => assignmentService.confirmAssignment(offer, dispatch),
    onRejected: async () => {},
    onExpired: async () => {}
  });

  createDispatch({ dispatchId: 'disp-1', orderId: ORDER.orderId });
  await dispatchService.startDispatch({ dispatchId: 'disp-1', order: ORDER });

  const offers = sent.filter((m) => m.type === 'OFFER_ORDER').map((m) => m.payload);
  return { sent, offers, assignmentService, offerHandler };
};

const accept = (offerHandler, offer) => offerHandler.handle({
  type: 'ACCEPT_OFFER',
  payload: {
    offerId: offer.offerId,
    dispatchId: offer.dispatchId,
    orderId: offer.orderId,
    driverId: offer.driverId
  }
});

test('NEW_ORDER carries its trace correlation into dispatch processing', async () => {
  clearDispatches();
  const traceId = 'a4d98086-74dd-4682-a402-103ec4cd3eb1';
  let receivedOrder;
  const orderHandler = createOrderHandler({
    onNewOrder: async (order) => { receivedOrder = order; },
    onCancelOrder: async () => {},
    onRetryOrder: async () => {}
  });

  await orderHandler.handle({
    type: 'NEW_ORDER',
    correlationId: traceId,
    payload: { ...ORDER, orderId: 812 }
  });

  assert.equal(receivedOrder.traceId, traceId);
  assert.equal(receivedOrder.orderId, 812);
});

test('getClosestDrivers ordena por cercanía, limita el resultado e ignora repartidores sin ubicación', () => {
  const drivers = [
    { driverId: 'lejos', location: { lat: -0.5, lng: -78.5 } },
    { driverId: 'sin-ubicacion', location: null },
    { driverId: 'cerca', location: { lat: -0.2, lng: -78.5 } },
    { driverId: 'medio', location: { lat: -0.3, lng: -78.5 } }
  ];

  const result = getClosestDrivers(drivers, DESTINATION, 2);

  assert.deepEqual(result.map((d) => d.driverId), ['cerca', 'medio']);
  assert.ok(result[0].distance < result[1].distance);
});

test('la oferta se envía solo a los 3 repartidores más cercanos', async () => {
  const { offers } = await setup();

  assert.deepEqual(
    offers.map((o) => o.driverId).sort(),
    ['d1', 'd2', 'd3']
  );
  assert.equal(offers[0].deliveryAddress, ORDER.deliveryAddress);
});

test('un repartidor no disponible no recibe ofertas', async () => {
  clearDrivers();
  clearDispatches();
  clearOffers();
  addDriver('ocupado', DESTINATION); // conectado pero sin marcarse disponible

  const sent = [];
  const dispatchService = createDispatchService({
    availabilityService: createAvailabilityService(),
    sendToWebSocket: async (m) => { sent.push(m); },
    expiresIn: 60_000,
    batchSize: 3
  });

  createDispatch({ dispatchId: 'disp-x', orderId: 7 });
  await dispatchService.startDispatch({ dispatchId: 'disp-x', order: { ...ORDER, orderId: 7 } });

  assert.equal(sent.filter((m) => m.type === 'OFFER_ORDER').length, 0);
  assert.equal(getDispatch('disp-x').status, 'SEARCHING'); // sigue buscando
});

test('asignación atómica: si dos repartidores aceptan, solo el primero se queda el pedido', async () => {
  const { offers, sent, offerHandler } = await setup();

  const [first, second] = offers;
  const results = await Promise.all([
    accept(offerHandler, first),
    accept(offerHandler, second)
  ]);

  assert.ok(results[0], 'el primero debe ganar');
  assert.equal(results[1], null, 'el segundo debe ser rechazado');

  const accepted = sent.filter((m) => m.type === 'OFFER_ACCEPTED');
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].payload.driverId, first.driverId);
  assert.equal(getDispatch('disp-1').acceptedDriverId, first.driverId);
});

test('al confirmarse la asignación se cancelan las ofertas de los demás y el repartidor queda ocupado', async () => {
  const { offers, sent, offerHandler, assignmentService } = await setup();
  const winner = offers[0];

  await accept(offerHandler, winner);
  const ok = await assignmentService.completeAssignment({
    dispatchId: winner.dispatchId,
    orderId: winner.orderId,
    driverId: winner.driverId,
    deliveryId: 55
  });

  assert.equal(ok, true);
  assert.equal(getDispatch('disp-1').status, 'ASSIGNED');
  assert.equal(getDriver(winner.driverId).busy, true);

  const cancelled = sent.filter((m) => m.type === 'CANCEL_OFFER').map((m) => m.payload.driverId).sort();
  assert.deepEqual(cancelled, offers.filter((o) => o.driverId !== winner.driverId).map((o) => o.driverId).sort());

  // Una segunda aceptación tardía ya no tiene efecto.
  assert.equal(await accept(offerHandler, offers[1]), null);
  assert.equal(getOffersByDispatch('disp-1').filter((o) => o.status === 'ACCEPTED').length, 1);
});
